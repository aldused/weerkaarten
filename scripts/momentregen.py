#!/usr/bin/env python3
"""Neerslagintensiteit op het moment zelf en sneeuwval voor het vierluik.

Per model: 'regen' = alle neerslag op dat moment (regen, sneeuw en korrelhagel, mm/u) en
sneeuwval in cm over 1 uur, 3 uur en sinds de start van de run. Sneeuwval is de sneeuw uit
het model in mm water, met 1 mm water = 1 cm sneeuw. Bij HARMONIE telt korrelhagel mee: dat model
rekent een groot deel van de winterse neerslag als korrel. Bij ICON-D2 telt korrelhagel niet mee;
ECMWF kent hem niet als apart veld.

HARMONIE 43 en 46: KNMI P1, elk uur, op het eigen modelraster.
ICON-D2: PRR_GSP + PRS_GSP + PRG_GSP en SNOW_GSP, elk uur, plus de eigen radar van het model
         (DBZ_CMAX), zodat radar en momentneerslag altijd uit dezelfde run komen.
ECMWF:   tprate en sf, elke 3 uur (dus geen sneeuwval over 1 uur).
De intensiteiten zijn in de bron momentwaarden (stepType instant), geen uursommen.

launchd nl.edaldus.momentregen kijkt elke 20 minuten of er een nieuwe run is.

  python3 scripts/momentregen.py icond2 ecmwf              verwerken en uploaden naar R2
  python3 scripts/momentregen.py harmonie --map DIR        schrijven naar DIR, geen upload
"""
import gzip
import json
import os
import re
import sys
import tarfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import eccodes
import numpy as np
import requests

from icond2ruc_kwartier import BUCKET, EAST, NORTH, ROOT, SOUTH, WEST
from r2_credentials import r2_client

DWD = 'https://opendata.dwd.de/weather/nwp/v1/m/icon-d2/p/'
# Zelfde bestanden op twee plekken; valt de ene uit, dan neemt de andere het over. Niet de
# S3-spiegel: die geeft 503 in plaats van 404 voor een run die er nog niet is.
ECMWF = ('https://storage.googleapis.com/ecmwf-open-data', 'https://data.ecmwf.int/forecasts')
KNMI = 'https://api.dataplatform.knmi.nl/open-data/v1/datasets/harmonie_arome_cy{0}_p1/versions/1.0/files'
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


def message(data, run, step, name, kind='instant'):
    """Waarden plus controle dat dit het gevraagde veld van deze run is."""
    if data[:4] != b'GRIB':
        raise ValueError('geen GRIB ontvangen')
    msg = eccodes.codes_new_from_message(data)
    try:
        start = f"{eccodes.codes_get(msg, 'dataDate')}{eccodes.codes_get(msg, 'dataTime'):04d}"
        found = (start, eccodes.codes_get(msg, 'stepType'), int(eccodes.codes_get(msg, 'endStep')),
                 eccodes.codes_get(msg, 'shortName'))
        if found != (run.strftime('%Y%m%d%H%M'), kind, step, name):
            raise ValueError(f'onverwacht veld: {found}')
        eccodes.codes_set(msg, 'missingValue', MISSING)
        values = eccodes.codes_get_values(msg)
    finally:
        eccodes.codes_release(msg)
    return np.where(values >= MISSING, np.nan, values)


class IconD2:
    steps, workers = range(1, 49), 4
    extra = ('radar',)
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
        names = re.findall(r'href="([^"?]+)/"', get(DWD + 'DBZ_CMAX/r/').decode())
        runs = sorted(n for n in map(urllib.parse.unquote, names) if re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d', n))
        for name in reversed(runs):
            last = f'PT{self.steps[-1]:03d}H00M.grib2'
            if all(self.listed(field, name, last) for field in ('SNOW_GSP', 'DBZ_CMAX')):
                return datetime.strptime(name, '%Y-%m-%dT%H:%M').replace(tzinfo=timezone.utc)
        raise RuntimeError('Geen complete ICON-D2-run')

    @staticmethod
    def listed(field, name, last):
        try:
            return last in get(f'{DWD}{field}/r/{urllib.parse.quote(name)}/s/').decode()
        except urllib.error.HTTPError as error:
            if error.code != 404:
                raise
            return False

    def fields(self, run, step):
        folder = urllib.parse.quote(run.strftime('%Y-%m-%dT%H:%M'))

        def read(field, name, kind='instant'):
            v = message(get(f'{DWD}{field}/r/{folder}/s/PT{step:03d}H00M.grib2'), run, step, name, kind)
            if v.size != self.size:
                raise ValueError('Roosterbestand past niet')
            return v[self.index].reshape(351, 541)
        rate = read('PRR_GSP', 'lsrr') + read('PRS_GSP', 'lssfr') + read('PRG_GSP', 'PRG_GSP')
        return rate * 3600, read('SNOW_GSP', 'lsfwe', 'accum'), read('DBZ_CMAX', 'DBZ_CMAX')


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

    def field(self, run, step, rows, name, kind='instant'):
        row, = (r for r in rows if r['param'] == name)
        first = row['_offset']
        data = self.fetch(run, step, '.grib2',
                          {'Range': f"bytes={first}-{first + row['_length'] - 1}"})
        world = message(data, run, step, name, kind).reshape(1801, 3600)
        # Rij 0 is 90° N, kolom 0 is 180° W; uitvoer loopt van zuid naar noord.
        south, west = round((90 - SOUTH) * 10), round((WEST + 180) * 10)
        return world[south - 70:south + 1, west:west + 109][::-1]

    def fields(self, run, step):
        rows = [json.loads(x) for x in self.fetch(run, step, '.index').splitlines() if x]
        # sf staat in meter water.
        return self.field(run, step, rows, 'tprate') * 3600, self.field(run, step, rows, 'sf', 'accum') * 1000


class Harmonie:
    """Alleen de vijf benodigde velden per uur, via deelverzoeken uit het KNMI-tarbestand."""
    steps, workers = range(1, 61), 7
    snow = 'sneeuw en korrelhagel'
    PARTS, TOTALS = ('regen', 'sneeuw', 'korrel'), {'sneeuw': 'sneeuwtotaal', 'korrel': 'korreltotaal'}

    def __init__(self, cycle):
        from knmi_credentials import open_data_sleutel
        self.cycle, self.key = cycle, open_data_sleutel()
        self.grid, self.local = None, threading.local()

    def api(self, path, **params):
        r = requests.get(KNMI.format(self.cycle) + path, params=params, headers={'Authorization': self.key}, timeout=20)
        r.raise_for_status()
        return r.json()

    def latest(self):
        name = self.api('', maxKeys=1, orderBy='created', sorting='desc')['files'][0]['filename']
        stamp = re.fullmatch(rf'HARM{self.cycle}_V1_P1_(\d{{10}})\.tar', name)[1]
        return datetime.strptime(stamp, '%Y%m%d%H').replace(tzinfo=timezone.utc)

    def part(self, offset, size):
        if not hasattr(self.local, 'session'):
            self.local.session = requests.Session()
        for n in range(5):
            try:
                r = self.local.session.get(self.url, headers={'Range': f'bytes={offset}-{offset + size - 1}'}, timeout=30)
                if r.status_code == 206 and len(r.content) == size:
                    return r.content
            except requests.RequestException:
                pass  # de foutmelding zou de tijdelijke downloadlink tonen
            time.sleep(1.5 * 2 ** n)
        raise RuntimeError('KNMI-deelverzoek mislukt')

    def open(self, run):
        self.url = self.api(f'/HARM{self.cycle}_V1_P1_{run:%Y%m%d%H}.tar/url')['temporaryDownloadUrl']
        self.members, offset = {}, 0
        while len(self.members) < len(self.steps):
            block = self.part(offset, 1536)
            if not any(block[:512]):
                break
            info = tarfile.TarInfo.frombuf(block[:512], 'ascii', 'strict')
            if info.type == tarfile.XHDTYPE:
                offset += 1024
                info = tarfile.TarInfo.frombuf(block[1024:1536], 'ascii', 'strict')
            if info.isfile() and info.name.endswith('_GB') and f'_{run:%Y%m%d%H}00_' in info.name:
                lead = int(info.name.split('_')[-2]) // 100
                if lead in self.steps:
                    self.members[lead] = offset + 512, info.size
            offset += 512 + (info.size + 511) // 512 * 512
        if len(self.members) < len(self.steps):
            raise RuntimeError('KNMI-run is nog niet compleet')

    def kind(self, head):
        """Lengte van het bericht en welk veld het is: momentwaarde of som aan de grond."""
        if head[7] == 1:
            number = {181: 'regen', 184: 'sneeuw', 201: 'korrel'}.get(head[16])
            ground = head[17] == 105 and head[18:20] == bytes(2)
            instant, total = head[28] == 0, head[28] == 4
            size = int.from_bytes(head[4:7], 'big')
        else:
            pos, size = 16, int.from_bytes(head[8:16], 'big')
            while head[pos + 4] != 4:
                pos += int.from_bytes(head[pos:pos + 4], 'big')
            number = {65: 'regen', 66: 'sneeuw', 75: 'korrel'}.get(head[pos + 10])
            ground = head[6] == 0 and head[pos + 9] == 1 and head[pos + 22] == 1
            template = int.from_bytes(head[pos + 7:pos + 9], 'big')
            instant, total = template in (0, 1), template in (8, 11)
        if number and ground and instant:
            return size, number
        return size, Harmonie.TOTALS.get(number) if ground and total else None

    def fields(self, run, step):
        (offset, size), found = self.members[step], {}
        end = offset + size
        while offset < end and len(found) < 5:
            head = self.part(offset, min(640, end - offset))
            if head[:4] != b'GRIB':
                raise ValueError('geen GRIB ontvangen')
            span, name = self.kind(head)
            if name:
                msg = eccodes.codes_new_from_message(self.part(offset, span))
                try:
                    g = lambda k: eccodes.codes_get(msg, k)
                    if (g('dataDate'), g('dataTime'), g('endStep')) != (int(f'{run:%Y%m%d}'), run.hour * 100, step):
                        raise ValueError('KNMI-veld van een andere run of tijd')
                    eccodes.codes_set(msg, 'missingValue', MISSING)
                    values = eccodes.codes_get_values(msg).reshape(g('Nj'), g('Ni'))
                    if not g('jScansPositively'):
                        values = values[::-1]
                    lat = sorted(g(f'latitudeOf{x}GridPointInDegrees') for x in ('First', 'Last'))
                    lon = [(g(f'longitudeOf{x}GridPointInDegrees') + 180) % 360 - 180 for x in ('First', 'Last')]
                finally:
                    eccodes.codes_release(msg)
                grid = dict(n_lat=values.shape[0], n_lon=values.shape[1], lat_min=lat[0], lat_max=lat[1], lon_min=lon[0], lon_max=lon[1])
                if self.grid not in (None, grid):
                    raise ValueError('KNMI-raster wijzigt binnen de run')
                self.grid = grid
                found[name] = np.where(values >= MISSING, np.nan, values)
            offset += span
        if len(found) < 5:
            raise ValueError(f'KNMI-veld ontbreekt bij +{step}: alleen {sorted(found)}')
        return sum(found[p] for p in self.PARTS) * 3600, sum(found[t] for t in self.TOTALS.values())


MODELS = {'icond2': (IconD2, 'ICON-D2', 'DWD ICON-D2 PRR_GSP, PRS_GSP, PRG_GSP, SNOW_GSP en DBZ_CMAX'),
          'ecmwf': (Ecmwf, 'ECMWF IFS', 'ECMWF IFS 0,1° tprate en sf (CC-BY-4.0)'),
          'harmonie': (lambda: Harmonie(43), 'HARMONIE 43', 'KNMI HARMONIE-AROME Cy43 P1 (CC-BY-4.0)'),
          'harmonie46': (lambda: Harmonie(46), 'HARMONIE 46', 'KNMI HARMONIE-AROME Cy46 P1 (CC-BY-4.0)')}


def snowfall(total, steps):
    """Sneeuwval in cm: per venster (eerste uur met een volledig venster, waarden per stap)."""
    hour = steps[1] - steps[0]
    since = np.concatenate([np.zeros_like(total[:1]), total])  # +0 uur is nul
    if np.diff(since, axis=0).min() < -.5:
        raise RuntimeError('Sneeuwsom daalt binnen de run')
    result = {'sneeuwsom': (steps[0], total)}
    for hours in (1, 3):
        n = hours // hour
        if n:
            window = np.zeros_like(total)
            window[n - 1:] = since[n:] - since[:-n]
            result[f'sneeuw{hours}'] = hours, window
    return result


def pack(values, scale=SCALE, power=POWER):
    n, rows, cols = values.shape
    data = np.clip(np.rint(scale * np.maximum(values, 0) ** (1 / power)), 0, 255).astype(np.uint8)
    return np.array([rows, cols, n, 1], '<u2').tobytes() + bytes([1]) + bytes(7) + data.tobytes()


def update(key, folder=None):
    from botocore.exceptions import ClientError
    kind, model, credit = MODELS[key]
    source = kind()
    snow = getattr(source, 'snow', 'sneeuw')
    run = source.latest()
    run_utc = run.strftime('%Y-%m-%dT%H:%MZ')
    index = f'moment_{key}_meta.json'
    s3 = None if folder else r2_client()
    if s3:
        try:
            online = json.loads(s3.get_object(Bucket=BUCKET, Key=index)['Body'].read())
            # Een run die nog volgens een andere definitie van sneeuwval online staat, wordt opnieuw gemaakt.
            same = online.get('sneeuwval', 'sneeuw') == snow
            wanted = {'sneeuwsom', *getattr(source, 'extra', ())}
            if online['run_utc'] >= run_utc and same and wanted <= set(online['parameters']):
                return f'{key} {run_utc} staat al online'
        except ClientError as error:
            if error.response['Error']['Code'] not in ('NoSuchKey', '404'):
                raise
    t0 = time.time()
    if hasattr(source, 'open'):
        source.open(run)
    with ThreadPoolExecutor(source.workers) as pool:
        rate, total, *radar = map(np.stack, zip(*pool.map(lambda h: source.fields(run, h), source.steps)))
    for name, values, most in (('mm/u', rate, 1000), ('cm sneeuw', total, 1000), *(('dBZ', v, 90) for v in radar)):
        if not np.isfinite(values).all() or values.min() < (-200 if name == 'dBZ' else -.1) or values.max() > most:
            raise RuntimeError(f'Ongeldige waarden: {values.min()} tot {values.max()} {name}')
    stem, files, parameters = f'moment_{key}_{run:%Y%m%d%H}', {}, {}
    labels = {'regen': 'Neerslagintensiteit op het moment (mm/u)', 'sneeuw1': 'Sneeuwval in 1 uur (cm)',
              'sneeuw3': 'Sneeuwval in 3 uur (cm)', 'sneeuwsom': 'Sneeuwval sinds de start van de run (cm)'}
    for name, (first, values) in {'regen': (source.steps[0], rate), **snowfall(total, source.steps)}.items():
        file = stem + ('' if name == 'regen' else '_' + name) + '.bin'
        files[file] = pack(values)
        parameters[name] = {'file': file, 'components': 1, 'scale': SCALE, 'power': POWER, 'vanaf_uur': first,
                            'label': labels[name]}
    for values in radar:
        files[stem + '_radar.bin'] = pack(values, 3, 1)
        parameters['radar'] = {'file': stem + '_radar.bin', 'components': 1, 'scale': 3, 'power': 1,
                               'vanaf_uur': source.steps[0], 'label': 'Gesimuleerde radar dbz_cmax (dBZ, instantaan)'}
    n = len(source.steps)
    meta = json.dumps({
        'model': model, 'run_utc': run_utc, 'bijgewerkt': datetime.now(timezone.utc).isoformat(timespec='seconds'),
        'tijden_utc': [(run + timedelta(hours=h)).strftime('%Y-%m-%dT%H:%MZ') for h in source.steps],
        'grid': {'lat_min': SOUTH, 'lat_max': NORTH, 'lon_min': WEST, 'lon_max': EAST, **source.grid},
        'sneeuwval': snow, 'parameters': parameters, 'source': credit}, indent=1).encode()
    if folder:
        os.makedirs(folder, exist_ok=True)
        for file, data in (*files.items(), (index, meta)):
            with open(os.path.join(folder, file), 'wb') as f:
                f.write(data)
    else:
        for file, data in files.items():
            s3.put_object(Bucket=BUCKET, Key=file, Body=gzip.compress(data, 6, mtime=0),
                          ContentType='application/octet-stream', ContentEncoding='gzip')
        s3.put_object(Bucket=BUCKET, Key=index, Body=meta, ContentType='application/json', CacheControl='no-cache')
        found = s3.list_objects_v2(Bucket=BUCKET, Prefix=f'moment_{key}_').get('Contents', [])
        runs = {}
        for o in found:
            if m := re.fullmatch(rf'moment_{key}_(\d{{10}})(_sneeuw(1|3|som)|_radar)?\.bin', o['Key']):
                runs.setdefault(m[1], []).append(o['Key'])
        for old in sorted(runs)[:-KEEP]:
            for file in runs[old]:
                s3.delete_object(Bucket=BUCKET, Key=file)
    return f'{key} {run_utc}: {n} momenten, {time.time() - t0:.0f} s, hoogste {rate.max():.1f} mm/u, {total.max():.1f} cm sneeuw'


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
