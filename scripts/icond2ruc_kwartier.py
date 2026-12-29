#!/usr/bin/env python3
"""Neerslag per kwartier uit ICON-D2-RUC en ICON-D2 voor het vierluik (laag rateQuarter).

Bron: DWD open data, TOT_PREC (alle neerslag sinds modelstart, in mm).
Het verschil tussen twee kwartieren maal vier geeft de gemiddelde intensiteit
in mm/u, dezelfde eenheid en kleurenschaal als de laag Neerslag.

Elke run krijgt een eigen bestand op R2 (harmonie-data.weerlab.nl); de index
<model>_kwartier_meta.json gaat als laatste mee. Een open pagina kan zo nooit
een index met het verkeerde bestand combineren. launchd:
nl.edaldus.ruc-kwartier en nl.edaldus.d2-kwartier.

  python3 scripts/icond2ruc_kwartier.py [icond2ruc] [icond2]   verwerken en uploaden
  ... --droog      verwerken zonder upload
  ... --map DIR    schrijven naar DIR, geen upload
Zonder modelnaam: alleen icond2ruc.
"""
import gzip
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import eccodes
import numpy as np
from botocore.exceptions import ClientError
from scipy.spatial import cKDTree

from r2_credentials import r2_client

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUCKET = 'weerlab-harmonie'
KEEP = 3  # runs die blijven staan voor pagina's die nog open zijn
# DWD-map, naam in de index en aantal uren. Het rooster staat in <model>_grid_coords.npz.
MODELS = {'icond2ruc': ('icon-d2-ruc', 'ICON-D2-RUC', 14), 'icond2': ('icon-d2', 'ICON-D2', 48)}
WEST, EAST, SOUTH, NORTH, RES = 0.5, 11.3, 49.0, 56.0, 0.02
SCALE, POWER = 16, 2  # opslag: byte = 16 * wortel(mm/u), zoals de andere kaartvelden
MISSING = 9.9e30


def get(url, tries=3):
    for n in range(tries):
        try:
            with urllib.request.urlopen(url, timeout=30) as r:
                return r.read()
        except OSError:
            if n == tries - 1:
                raise
            time.sleep(2)


def base_url(key):
    return f'https://opendata.dwd.de/weather/nwp/v1/m/{MODELS[key][0]}/p/TOT_PREC/r/'


def step_url(key, run, minutes):
    folder = urllib.parse.quote(run.strftime('%Y-%m-%dT%H:%M'))
    return f'{base_url(key)}{folder}/s/PT{minutes // 60:03d}H{minutes % 60:02d}M.grib2'


def latest_run(key):
    base, hours = base_url(key), MODELS[key][2]
    names = re.findall(r'href="([^"?]+)/"', get(base).decode())
    runs = sorted(n for n in map(urllib.parse.unquote, names) if re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d', n))
    for name in reversed(runs):
        run = datetime.strptime(name, '%Y-%m-%dT%H:%M').replace(tzinfo=timezone.utc)
        listing = get(f'{base}{urllib.parse.quote(name)}/s/').decode()
        if all(f'PT{m // 60:03d}H{m % 60:02d}M.grib2' in listing for m in range(0, hours * 60 + 1, 15)):
            return run
    raise RuntimeError('Geen complete run bij DWD')


def decode(data, run, minutes):
    if data[:4] != b'GRIB':
        raise ValueError('geen GRIB ontvangen')
    msg = eccodes.codes_new_from_message(data)
    try:
        start = f"{eccodes.codes_get(msg, 'dataDate')}{eccodes.codes_get(msg, 'dataTime'):04d}"
        if start != run.strftime('%Y%m%d%H%M'):
            raise ValueError('bestand hoort bij andere run')
        end = datetime(*(eccodes.codes_get(msg, k + 'OfEndOfOverallTimeInterval')
                         for k in ('year', 'month', 'day', 'hour', 'minute')), tzinfo=timezone.utc)
        if minutes and end != run + timedelta(minutes=minutes):
            raise ValueError(f'afwijkend tijdvak: {end}')
        eccodes.codes_set(msg, 'missingValue', MISSING)
        values = eccodes.codes_get_values(msg)
    finally:
        eccodes.codes_release(msg)
    return np.where(values >= MISSING, np.nan, values)


def target_index(key, size):
    c = np.load(os.path.join(ROOT, f'{key}_grid_coords.npz'))
    if int(c['n']) != size:
        raise RuntimeError('Roosterbestand past niet bij deze run')
    lat, lon = c['lat'], c['lon']
    near = np.flatnonzero((lat > SOUTH - .5) & (lat < NORTH + .5) & (lon > WEST - .5) & (lon < EAST + .5))
    cos = np.cos(np.radians((SOUTH + NORTH) / 2))
    lats = SOUTH + RES * np.arange(round((NORTH - SOUTH) / RES) + 1)
    lons = WEST + RES * np.arange(round((EAST - WEST) / RES) + 1)
    x, y = np.meshgrid(lons, lats)
    _, k = cKDTree(np.c_[lat[near], lon[near] * cos]).query(np.c_[y.ravel(), x.ravel() * cos])
    return near[k], lats, lons


def published_run(s3, key):
    try:
        return json.loads(s3.get_object(Bucket=BUCKET, Key=f'{key}_kwartier_meta.json')['Body'].read())['run_utc']
    except ClientError as error:
        if error.response['Error']['Code'] in ('NoSuchKey', '404'):
            return ''
        raise


def remove_old(s3, key):
    listing = s3.list_objects_v2(Bucket=BUCKET, Prefix=f'{key}_kwartier_').get('Contents', [])
    runs = sorted(o['Key'] for o in listing if re.fullmatch(key + r'_kwartier_\d{10}\.bin', o['Key']))
    for name in runs[:-KEEP]:
        s3.delete_object(Bucket=BUCKET, Key=name)


def update(key='icond2ruc', upload=True, target=None):
    _, name, hours = MODELS[key]
    count = hours * 4
    run = latest_run(key)
    run_utc = run.strftime('%Y-%m-%dT%H:%MZ')
    s3 = r2_client() if upload else None
    # Beide tijden hebben hetzelfde vaste formaat, dus tekst vergelijken volstaat.
    if upload and published_run(s3, key) >= run_utc:
        return f'{key} run {run_utc} staat al online'
    minutes = range(0, hours * 60 + 1, 15)
    t0 = time.time()
    with ThreadPoolExecutor(4) as pool:
        raw = list(pool.map(lambda m: get(step_url(key, run, m)), minutes))
    index, lats, lons = target_index(key, decode(raw[0], run, 0).size)
    total = np.stack([decode(d, run, m)[index].astype(np.float32) for d, m in zip(raw, minutes)])
    amount = np.diff(total, axis=0)
    if not np.isfinite(amount).all():
        raise RuntimeError('Ontbrekende waarden in de bron')
    lowest = float(amount.min())
    if lowest < -.1:
        raise RuntimeError(f'Neerslagsom daalt: {lowest:.3f} mm')
    rate = np.maximum(amount, 0) * 4
    packed = np.clip(np.rint(SCALE * np.sqrt(rate)), 0, 255).astype(np.uint8)
    head = np.array([len(lats), len(lons), count, 1], '<u2').tobytes() + bytes([1]) + bytes(7)
    file = f"{key}_kwartier_{run:%Y%m%d%H}.bin"
    body = gzip.compress(head + packed.tobytes(), 6, mtime=0)
    local = ZoneInfo('Europe/Amsterdam')
    meta = json.dumps({
        'model': name, 'run_utc': run_utc, 'interval_minutes': 15,
        'bijgewerkt': datetime.now(local).isoformat(timespec='seconds'),
        'tijden_utc': [(run + timedelta(minutes=15 * (i + 1))).strftime('%Y-%m-%dT%H:%MZ') for i in range(count)],
        'grid': {'n_lat': len(lats), 'n_lon': len(lons), 'lat_min': SOUTH, 'lat_max': NORTH,
                 'lon_min': WEST, 'lon_max': EAST},
        'parameters': {'neerslag': {'file': file, 'components': 1, 'scale': SCALE, 'power': POWER,
                                    'label': 'Neerslag per kwartier, gemiddelde intensiteit (mm/u)'}},
        'source': f'DWD {name} TOT_PREC',
    }, indent=1).encode()
    if target:
        os.makedirs(target, exist_ok=True)
        for path, content in ((file, head + packed.tobytes()), (f'{key}_kwartier_meta.json', meta)):
            with open(os.path.join(target, path), 'wb') as out:
                out.write(content)
    if upload:
        s3.put_object(Bucket=BUCKET, Key=file, Body=body, ContentType='application/octet-stream',
                      ContentEncoding='gzip')
        s3.put_object(Bucket=BUCKET, Key=f'{key}_kwartier_meta.json', Body=meta, ContentType='application/json',
                      CacheControl='no-cache')
        remove_old(s3, key)
    size = sum(map(len, raw)) / 1e6
    return (f'{key} run {run_utc}: {count} kwartieren, {size:.0f} MB opgehaald, {len(body) / 1e6:.1f} MB {'online' if upload else 'niet geupload'}, {time.time() - t0:.0f} s, '
            f'laagste verschil {lowest:.3f} mm, hoogste {rate.max():.1f} mm/u')


def main(args):
    target = args[args.index('--map') + 1] if '--map' in args else None
    failed = False
    for key in [k for k in MODELS if k in args] or ['icond2ruc']:
        now = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
        try:
            print(now, update(key, '--droog' not in args and not target, target), flush=True)
        except Exception as error:  # het andere model gaat gewoon door
            failed = True
            print(now, key, 'MISLUKT:', repr(error), flush=True)
    return failed


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
