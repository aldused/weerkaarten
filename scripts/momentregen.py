#!/usr/bin/env python3
"""Regenintensiteit op het moment zelf voor ICON-D2 en ECMWF (vierluik, laag rainNow).

ICON-D2: PRR_GSP, elk uur. Sneeuw en korrelhagel zijn aparte velden en tellen niet mee.
ECMWF:   tprate (alle neerslag), elke 3 uur. Waar ptype sneeuw, natte sneeuw, een
         mengvorm of ijskorrels geeft, is de regen nul; ijzel telt als regen.
Beide velden zijn in de bron momentwaarden (stepType instant), geen uursommen.

launchd nl.edaldus.momentregen kijkt elke 20 minuten of er een nieuwe run is.

  python3 scripts/momentregen.py icond2 ecmwf              verwerken en uploaden naar R2
  python3 scripts/momentregen.py icond2 ecmwf --map DIR    schrijven naar DIR, geen upload
"""
import gzip
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import eccodes
import numpy as np

from icond2ruc_kwartier import BUCKET, EAST, NORTH, ROOT, SOUTH, WEST
from r2_credentials import r2_client

DWD = 'https://opendata.dwd.de/weather/nwp/v1/m/icon-d2/p/PRR_GSP/r/'
# Zelfde bestanden op twee plekken; valt de ene uit, dan neemt de andere het over. Niet de
# S3-spiegel: die geeft 503 in plaats van 404 voor een run die er nog niet is.
ECMWF = ('https://storage.googleapis.com/ecmwf-open-data', 'https://data.ecmwf.int/forecasts')
FROZEN = (5, 6, 7, 8)  # codetabel 4.201, zelfde keuze als ecmwf_overview (PTYPE_FROZEN)
SCALE, POWER = 16, 2
MISSING = 9.9e30
KEEP = 3


def get(url, headers=None, tries=6):
    for n in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=headers or {}), timeout=60) as r:
                return r.read()
        except OSError as error:  # ook HTTPError; 404 wordt niet beter van wachten
            if n == tries - 1 or getattr(error, 'code', 500) in (403, 404):
                raise
            time.sleep(1.5 * 2 ** n)


def message(data, run, step, name):
    """Waarden plus controle dat dit het gevraagde momentveld van deze run is."""
    if data[:4] != b'GRIB':
        raise ValueError('geen GRIB ontvangen')
    msg = eccodes.codes_new_from_message(data)
    try:
        start = f"{eccodes.codes_get(msg, 'dataDate')}{eccodes.codes_get(msg, 'dataTime'):04d}"
        found = (start, eccodes.codes_get(msg, 'stepType'), int(eccodes.codes_get(msg, 'endStep')),
                 eccodes.codes_get(msg, 'shortName'))
        if found != (run.strftime('%Y%m%d%H%M'), 'instant', step, name):
            raise ValueError(f'onverwacht veld: {found}')
        eccodes.codes_set(msg, 'missingValue', MISSING)
        values = eccodes.codes_get_values(msg)
    finally:
        eccodes.codes_release(msg)
    return np.where(values >= MISSING, np.nan, values)


class IconD2:
    steps, workers = range(1, 49), 4
    grid = dict(n_lat=351, n_lon=541)

    def __init__(self):
        c = np.load(os.path.join(ROOT, 'icond2_grid_coords.npz'))
        from scipy.spatial import cKDTree
        lat, lon = c['lat'], c['lon']
        near = np.flatnonzero((lat > SOUTH - .5) & (lat < NORTH + .5) & (lon > WEST - .5) & (lon < EAST + .5))
        cos = np.cos(np.radians((SOUTH + NORTH) / 2))
        x, y = np.meshgrid(np.linspace(WEST, EAST, 541), np.linspace(SOUTH, NORTH, 351))
        _, k = cKDTree(np.c_[lat[near], lon[near] * cos]).query(np.c_[y.ravel(), x.ravel() * cos])
        self.size, self.index = lat.size, near[k]

    def latest(self):
        names = re.findall(r'href="([^"?]+)/"', get(DWD).decode())
        runs = sorted(n for n in map(urllib.parse.unquote, names) if re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d', n))
        for name in reversed(runs):
            if f'PT{self.steps[-1]:03d}H00M.grib2' in get(f'{DWD}{urllib.parse.quote(name)}/s/').decode():
                return datetime.strptime(name, '%Y-%m-%dT%H:%M').replace(tzinfo=timezone.utc)
        raise RuntimeError('Geen complete ICON-D2-run')

    def rate(self, run, step):
        folder = urllib.parse.quote(run.strftime('%Y-%m-%dT%H:%M'))
        v = message(get(f'{DWD}{folder}/s/PT{step:03d}H00M.grib2'), run, step, 'lsrr')
        if v.size != self.size:
            raise ValueError('Roosterbestand past niet')
        return v[self.index].reshape(351, 541) * 3600


class Ecmwf:
    steps, workers = range(3, 145, 3), 2
    grid = dict(n_lat=71, n_lon=109)

    @staticmethod
    def fetch(run, step, suffix, headers=None):
        path = f'{run:%Y%m%d}/{run:%H}z/ifs/0p1/oper/{run:%Y%m%d%H}0000-{step}h-oper-fc-sfc{suffix}'
        try:
            return get(f'{ECMWF[0]}/{path}', headers, 3)
        except OSError:
            return get(f'{ECMWF[1]}/{path}', headers, 3)

    def latest(self):
        run = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
        run -= timedelta(hours=run.hour % 6)
        for _ in range(8):
            try:
                self.fetch(run, self.steps[-1], '.index')
                return run
            except urllib.error.HTTPError as error:
                if error.code not in (403, 404):
                    raise
                run -= timedelta(hours=6)
        raise RuntimeError('Geen complete ECMWF-run')

    def field(self, run, step, rows, name):
        row, = (r for r in rows if r['param'] == name)
        first = row['_offset']
        data = self.fetch(run, step, '.grib2',
                          {'Range': f"bytes={first}-{first + row['_length'] - 1}"})
        world = message(data, run, step, name).reshape(1801, 3600)
        # Rij 0 is 90° N, kolom 0 is 180° W; uitvoer loopt van zuid naar noord.
        south, west = round((90 - SOUTH) * 10), round((WEST + 180) * 10)
        return world[south - 70:south + 1, west:west + 109][::-1]

    def rate(self, run, step):
        rows = [json.loads(x) for x in self.fetch(run, step, '.index').splitlines() if x]
        kind = np.rint(self.field(run, step, rows, 'ptype'))
        return np.where(np.isin(kind, FROZEN), 0, self.field(run, step, rows, 'tprate') * 3600)


MODELS = {'icond2': (IconD2, 'ICON-D2', 'DWD ICON-D2 PRR_GSP'),
          'ecmwf': (Ecmwf, 'ECMWF IFS', 'ECMWF IFS 0,1° tprate en ptype (CC-BY-4.0)')}


def update(key, folder=None):
    from botocore.exceptions import ClientError
    kind, model, credit = MODELS[key]
    source = kind()
    run = source.latest()
    run_utc = run.strftime('%Y-%m-%dT%H:%MZ')
    index = f'moment_{key}_meta.json'
    s3 = None if folder else r2_client()
    if s3:
        try:
            if json.loads(s3.get_object(Bucket=BUCKET, Key=index)['Body'].read())['run_utc'] >= run_utc:
                return f'{key} {run_utc} staat al online'
        except ClientError as error:
            if error.response['Error']['Code'] not in ('NoSuchKey', '404'):
                raise
    t0 = time.time()
    with ThreadPoolExecutor(source.workers) as pool:
        rate = np.stack(list(pool.map(lambda h: source.rate(run, h), source.steps)))
    if not np.isfinite(rate).all() or rate.min() < -.01 or rate.max() > 1000:
        raise RuntimeError(f'Ongeldige waarden: {rate.min()} tot {rate.max()} mm/u')
    packed = np.clip(np.rint(SCALE * np.sqrt(np.maximum(rate, 0))), 0, 255).astype(np.uint8)
    n, rows, cols = packed.shape
    head = np.array([rows, cols, n, 1], '<u2').tobytes() + bytes([1]) + bytes(7)
    name = f'moment_{key}_{run:%Y%m%d%H}.bin'
    meta = json.dumps({
        'model': model, 'run_utc': run_utc, 'bijgewerkt': datetime.now(timezone.utc).isoformat(timespec='seconds'),
        'tijden_utc': [(run + timedelta(hours=h)).strftime('%Y-%m-%dT%H:%MZ') for h in source.steps],
        'grid': {**source.grid, 'lat_min': SOUTH, 'lat_max': NORTH, 'lon_min': WEST, 'lon_max': EAST},
        'parameters': {'regen': {'file': name, 'components': 1, 'scale': SCALE, 'power': POWER,
                                 'label': 'Regenintensiteit op het moment (mm/u)'}},
        'source': credit}, indent=1).encode()
    raw = head + packed.tobytes()
    if folder:
        os.makedirs(folder, exist_ok=True)
        for file, data in ((name, raw), (index, meta)):
            with open(os.path.join(folder, file), 'wb') as f:
                f.write(data)
    else:
        s3.put_object(Bucket=BUCKET, Key=name, Body=gzip.compress(raw, 6, mtime=0),
                      ContentType='application/octet-stream', ContentEncoding='gzip')
        s3.put_object(Bucket=BUCKET, Key=index, Body=meta, ContentType='application/json', CacheControl='no-cache')
        found = s3.list_objects_v2(Bucket=BUCKET, Prefix=f'moment_{key}_').get('Contents', [])
        old = sorted(o['Key'] for o in found if re.fullmatch(rf'moment_{key}_\d{{10}}\.bin', o['Key']))
        for file in old[:-KEEP]:
            s3.delete_object(Bucket=BUCKET, Key=file)
    return f'{key} {run_utc}: {n} momenten, {time.time() - t0:.0f} s, hoogste {rate.max():.1f} mm/u'


def main(args):
    folder = args[args.index('--map') + 1] if '--map' in args else None
    failed = False
    for key in (a for a in args if a in MODELS):
        stamp = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
        try:
            print(stamp, update(key, folder), flush=True)
        except Exception as error:  # het andere model gaat gewoon door
            failed = True
            print(stamp, key, 'MISLUKT:', repr(error), flush=True)
    return failed


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
