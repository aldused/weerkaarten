#!/usr/bin/env python3
"""Extra windkaarten voor het vierluik: hoogste windstoot, wind op 100 m en wind op 300 hPa.

Per model en modelrun, op het eigen modelraster:
  stootmax  hoogste windstoot op 10 m sinds de start van de run (km/u)
  wind100   wind op 100 m (snelheid en richting) met luchtdruk op zeeniveau
  wind300   wind op 300 hPa (snelheid en richting) met de hoogte van dat drukvlak (dam)

HARMONIE 43 en 46: elk uur; de grondvelden uit KNMI P1, 300 hPa uit P3. Dat laatste raster is
         gedraaid; plaats en windrichting worden daarom teruggerekend.
ICON-D2: elk uur; wind op 100 m tussen de modelniveaus 63 en 62 (rond 78 en 127 m).
ECMWF:   elke 3 uur; druk, windstoten en wind op 300 hPa uit onze eigen bronbestanden van
         dezelfde run, wind op 100 m en de hoogte van 300 hPa uit de open data.

Elk uur staat als los gzip-blok in het bestand; de begin- en eindpunten staan in de index.

launchd nl.edaldus.windkaarten kijkt elke 20 minuten of er een nieuwe run is.

  python3 scripts/windkaarten.py icond2 ecmwf              verwerken en uploaden naar R2
  python3 scripts/windkaarten.py harmonie --map DIR        schrijven naar DIR, geen upload
"""
import gzip
import json
import os
import re
import sys
import threading
import time
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import eccodes
import numpy as np
import requests

import momentregen as moment
from icond2ruc_kwartier import BUCKET
from momentregen import DWD, KEEP, MISSING, get, message
from r2_credentials import r2_client

SOUTH, NORTH, WEST, EAST = moment.SOUTH, moment.NORTH, moment.WEST, moment.EAST
G = 9.80665
FIELDS = ('u100', 'v100', 'druk', 'u300', 'v300', 'z300', 'stoot')  # m/s, hPa, dam, m/s


class Package(moment.Harmonie):
    """Een KNMI-pakket: P1 (grond, 49-56 N) of P3 (drukvlakken, groter en gedraaid raster)."""
    def __init__(self, cycle, part, names):
        super().__init__(cycle)
        self.product, self.names = part, names

    def api(self, path, **params):
        url = moment.KNMI.format(self.cycle).replace('_p1/', f'_{self.product.lower()}/')
        r = requests.get(url + path.replace('_P1_', f'_{self.product}_'), params=params,
                         headers={'Authorization': self.key}, timeout=20)
        r.raise_for_status()
        return r.json()

    def latest(self):
        name = self.api('', maxKeys=1, orderBy='created', sorting='desc')['files'][0]['filename']
        stamp = re.fullmatch(rf'HARM{self.cycle}_V1_{self.product}_(\d{{10}})\.tar', name)[1]
        return datetime.strptime(stamp, '%Y%m%d%H').replace(tzinfo=timezone.utc)

    @staticmethod
    def wanted(head):
        """Lengte van het bericht en de naam van het veld, uit alleen de kop."""
        if head[7] == 1:
            size, level = int.from_bytes(head[4:7], 'big'), int.from_bytes(head[18:20], 'big')
            return size, {(33, 105, 100): 'u100', (34, 105, 100): 'v100', (33, 100, 300): 'u300', (34, 100, 300): 'v300',
                          (6, 100, 300): 'z300', (1, 103, 0): 'druk', (162, 105, 10): 'su',
                          (163, 105, 10): 'sv'}.get((head[16], head[17], level))
        pos, size = 16, int.from_bytes(head[8:16], 'big')
        while head[pos + 4] != 4:
            pos += int.from_bytes(head[pos:pos + 4], 'big')
        surface = head[pos + 22]
        if surface == 101:  # zeeniveau heeft geen hoogte
            return size, 'druk' if (head[pos + 9], head[pos + 10]) in ((3, 0), (3, 1)) else None
        factor = head[pos + 23]
        level = int.from_bytes(head[pos + 24:pos + 28], 'big') / 10 ** (factor if factor < 128 else 128 - factor)
        return size, {(2, 2, 103, 100): 'u100', (2, 3, 103, 100): 'v100', (2, 2, 100, 30000): 'u300', (2, 3, 100, 30000): 'v300',
                      (3, 4, 100, 30000): 'z300', (2, 23, 103, 10): 'su',
                      (2, 24, 103, 10): 'sv'}.get((head[pos + 9], head[pos + 10], surface, level))

    def fields(self, run, step):
        (offset, size), found = self.members[step], {}
        end = offset + size
        while offset < end and len(found) < len(self.names):
            head = self.part(offset, min(640, end - offset))
            if head[:4] != b'GRIB':
                raise ValueError('geen GRIB ontvangen')
            span, name = self.wanted(head)
            if name in self.names:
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
                    turned = g('gridType') == 'rotated_ll'
                    pole = (g('latitudeOfSouthernPoleInDegrees'), g('longitudeOfSouthernPoleInDegrees')) if turned else None
                    if turned != (self.product == 'P3') or turned and not g('uvRelativeToGrid') and name != 'z300':
                        raise ValueError(f'Onverwacht KNMI-raster in {self.product}')
                finally:
                    eccodes.codes_release(msg)
                self.grid = dict(n_lat=values.shape[0], n_lon=values.shape[1], lat_min=lat[0], lat_max=lat[1], lon_min=lon[0], lon_max=lon[1])
                self.pole = pole
                found[name] = np.where(values >= MISSING, np.nan, values)
            offset += span
        if len(found) < len(self.names):
            raise ValueError(f'KNMI-veld ontbreekt bij +{step}: alleen {sorted(found)}')
        return found


def turn(lat, lon, pole):
    """Gewone lengte en breedte omzetten naar die van het gedraaide raster (graden)."""
    lat, lon, tilt = np.radians(lat), np.radians(lon - pole[1]), np.radians(pole[0] + 90)
    x, y, z = np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.sin(lat)
    return (np.degrees(np.arcsin(z * np.cos(tilt) - x * np.sin(tilt))),
            np.degrees(np.arctan2(y, x * np.cos(tilt) + z * np.sin(tilt))))


class Regrid:
    """Van het gedraaide raster naar het grondraster, met de wind weer op het echte noorden."""
    def __init__(self, source, pole, target):
        lat, lon = np.meshgrid(np.linspace(target['lat_min'], target['lat_max'], target['n_lat']),
                               np.linspace(target['lon_min'], target['lon_max'], target['n_lon']), indexing='ij')
        rlat, rlon = turn(lat, lon, pole)
        self.y = (rlat - source['lat_min']) / (source['lat_max'] - source['lat_min']) * (source['n_lat'] - 1)
        self.x = (rlon - source['lon_min']) / (source['lon_max'] - source['lon_min']) * (source['n_lon'] - 1)
        if self.y.min() < 0 or self.x.min() < 0 or self.y.max() > source['n_lat'] - 1 or self.x.max() > source['n_lon'] - 1:
            raise ValueError('KNMI-raster dekt de kaart niet')
        step = 1e-3  # een klein stukje naar het oosten, gezien vanaf het gedraaide raster
        lat2, lon2 = turn(lat, lon + step, pole)
        east, north = (lon2 - rlon) * np.cos(np.radians(rlat)), lat2 - rlat
        self.cos, self.sin = east / np.hypot(east, north), north / np.hypot(east, north)

    def value(self, field):
        from scipy.ndimage import map_coordinates
        return map_coordinates(field, [self.y, self.x], order=1)

    def wind(self, u, v):
        u, v = self.value(u), self.value(v)
        return u * self.cos + v * self.sin, v * self.cos - u * self.sin


class Harmonie:
    steps, workers = range(1, 61), 7

    def __init__(self, cycle):
        self.ground = Package(cycle, 'P1', ('u100', 'v100', 'druk', 'su', 'sv'))
        self.upper = Package(cycle, 'P3', ('u300', 'v300', 'z300'))
        self.regrid, self.lock = None, threading.Lock()

    def latest(self):
        return min(self.ground.latest(), self.upper.latest())

    def open(self, run):
        with ThreadPoolExecutor(2) as pool:
            list(pool.map(lambda p: p.open(run), (self.ground, self.upper)))

    def fields(self, run, step):
        low, high = self.ground.fields(run, step), self.upper.fields(run, step)
        with self.lock:
            if self.regrid is None:
                self.grid = self.ground.grid
                self.regrid = Regrid(self.upper.grid, self.upper.pole, self.grid)
        u3, v3 = self.regrid.wind(high['u300'], high['v300'])
        return (low['u100'], low['v100'], low['druk'] / 100, u3, v3, self.regrid.value(high['z300']) / G / 10,
                np.hypot(low['su'], low['sv']))


class IconD2(moment.IconD2):
    PATHS = ('VMAX_10M', 'PMSL', 'U/lvt1/100/lv1/30000', 'V/lvt1/100/lv1/30000', 'FI/lvt1/100/lv1/30000',
             *(f'{c}/lvt1/150/lv1/{n}' for c in 'UV' for n in (62, 63)))

    def __init__(self):
        super().__init__()
        self.weight = None

    def value(self, path, run, step, name, kind='instant'):
        folder = urllib.parse.quote(run.strftime('%Y-%m-%dT%H:%M'))
        v = message(get(f'{DWD}{path}/r/{folder}/s/PT{step:03d}H00M.grib2'), run, step, name, kind)
        if v.size != self.size:
            raise ValueError('Roosterbestand past niet')
        return v[self.index].reshape(351, 541)

    def open(self, run):
        folder = urllib.parse.quote(run.strftime('%Y-%m-%dT%H:%M'))
        height = {}
        for level in (62, 63, 64, 66):  # hoogte van de laaggrenzen; 66 is de grond
            msg = eccodes.codes_new_from_message(get(f'{DWD}HHL/lvt1/150/lv1/{level}/r/{folder}/s/PT000H00M.grib2'))
            height[level] = eccodes.codes_get_values(msg)[self.index].reshape(351, 541)
            eccodes.codes_release(msg)
        low, high = ((height[n] + height[n + 1]) / 2 - height[66] for n in (63, 62))
        if low.max() > 100 or high.min() < 100:
            raise ValueError('100 m valt buiten de twee modelniveaus')
        self.weight = np.log(100 / low) / np.log(high / low)

    def latest(self):
        """Nieuwste run waarvan alle velden tot en met het laatste uur klaarstaan."""
        names = re.findall(r'href="([^"?]+)/"', get(DWD + 'VMAX_10M/r/').decode())
        runs = sorted(n for n in map(urllib.parse.unquote, names) if re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d', n))
        last = f'PT{self.steps[-1]:03d}H00M.grib2'
        for name in reversed(runs):
            if all(self.listed(field, name, last) for field in self.PATHS):
                return datetime.strptime(name, '%Y-%m-%dT%H:%M').replace(tzinfo=timezone.utc)
        raise RuntimeError('Geen complete ICON-D2-run')

    def fields(self, run, step):
        read = lambda *a: self.value(a[0], run, step, *a[1:])
        level = lambda c, n: read(f'{c.upper()}/lvt1/150/lv1/{n}', c)
        at100 = [level(c, 63) * (1 - self.weight) + level(c, 62) * self.weight for c in 'uv']
        return (*at100, read('PMSL', 'prmsl') / 100, read('U/lvt1/100/lv1/30000', 'u'), read('V/lvt1/100/lv1/30000', 'v'),
                read('FI/lvt1/100/lv1/30000', 'z') / G / 10, read('VMAX_10M', 'max_i10fg', 'max'))


class Ecmwf(moment.Ecmwf):
    """Onze eigen bronbestanden (uurwaarden) bepalen de run; de open data vult aan."""
    own = 'https://harmonie-data.weerlab.nl/'

    def read(self, name):
        body = get(self.own + name, {'User-Agent': 'Mozilla/5.0'})
        return gzip.decompress(body) if body[:2] == b'\x1f\x8b' else body

    def latest(self):
        self.meta = json.loads(self.read('ecmwf_native_canvas_meta.json'))
        return datetime.fromisoformat(self.meta['run_utc'].replace('Z', '+00:00'))

    def open(self, run):
        times = [datetime.fromisoformat(t.replace('Z', '+00:00')).replace(tzinfo=timezone.utc) for t in self.meta['tijden']]
        self.lead = {round((t - run).total_seconds() / 3600): i for i, t in enumerate(times)}
        self.data = {}
        for name, parts in (('druk', 1), ('wind_300hPa', 2), ('windstoten', 2)):
            raw = self.read(self.meta['parameters'][name]['file'])
            n, m, steps, c = np.frombuffer(raw[:8], '<u2')
            if raw[8] or (n, m, steps, c) != (71, 109, len(times), parts):
                raise ValueError(f'Onverwacht bronbestand: {name}')
            self.data[name] = np.frombuffer(raw[16:], '<f4').reshape(steps, c, n, m)
        self.gust = np.fmax.accumulate(np.hypot(*self.data['windstoten'].transpose(1, 0, 2, 3)), axis=0)

    def pressure_level(self, run, step, name):
        path = f'{run:%Y%m%d}/{run:%H}z/ifs/0p1/oper/{run:%Y%m%d%H}0000-{step}h-oper-fc-pl'
        for base in moment.ECMWF:
            try:
                rows = [json.loads(x) for x in get(f'{base}/{path}.index', None, 3).splitlines() if x]
                row, = (r for r in rows if r['param'] == name and r.get('levelist') == '300')
                first = row['_offset']
                data = get(f'{base}/{path}.grib2', {'Range': f"bytes={first}-{first + row['_length'] - 1}"}, 3)
                break
            except OSError:
                if base == moment.ECMWF[-1]:
                    raise
        return self.crop(message(data, run, step, name))

    @staticmethod
    def crop(world):
        south, west = round((90 - SOUTH) * 10), round((WEST + 180) * 10)
        return world.reshape(1801, 3600)[south - 70:south + 1, west:west + 109][::-1]

    def fields(self, run, step):
        rows = [json.loads(x) for x in self.fetch(run, step, '.index').splitlines() if x]
        i = self.lead[step]
        u3, v3 = self.data['wind_300hPa'][i]
        return (self.field(run, step, rows, '100u'), self.field(run, step, rows, '100v'), self.data['druk'][i][0] / 100,
                u3, v3, self.pressure_level(run, step, 'gh') / 10, self.gust[i])


MODELS = {'harmonie': (lambda: Harmonie(43), 'HARMONIE 43', 'KNMI HARMONIE-AROME Cy43 P1 en P3 (CC-BY-4.0)'),
          'harmonie46': (lambda: Harmonie(46), 'HARMONIE 46', 'KNMI HARMONIE-AROME Cy46 P1 en P3 (CC-BY-4.0)'),
          'icond2': (IconD2, 'ICON-D2', 'DWD ICON-D2 U, V, FI, PMSL en VMAX_10M'),
          'ecmwf': (Ecmwf, 'ECMWF IFS', 'ECMWF IFS 0,1° (CC-BY-4.0)')}
LIMITS = {'druk': (900, 1080), 'z300': (780, 1000), 'stoot': (0, 90)}


def byte(values, scale):
    return np.clip(np.rint(values * scale), 0, 255).astype(np.uint8)


def word(values, scale, offset):
    return np.clip(np.rint((values - offset) / scale), 0, 65535).astype('<u2')


def vector(u, v, scale):
    """Snelheid en de richting waar de wind heen waait, elk in een byte."""
    heading = np.rint(np.degrees(np.arctan2(u, v)) / 360 * 256).astype(int) % 256
    return np.stack([byte(np.hypot(u, v), scale), heading.astype(np.uint8)], axis=1)


def blocks(values):
    """Een gzip-blok per tijdstap, zodat de kaart alleen het gekozen uur ophaalt."""
    parts = [gzip.compress(v.tobytes(), 6, mtime=0) for v in values]
    return b''.join(parts), np.cumsum([0] + [len(p) for p in parts]).tolist()


def outdated(key, names):
    """Bestanden van dit script die niet bij de nieuwste runs horen."""
    runs = {}
    for name in names:
        if m := re.fullmatch(rf'wind_{key}_(\d{{10}})_(?:stootmax|wind100|druk|wind300|hoogte300)\.bin', name):
            runs.setdefault(m[1], []).append(name)
    return [name for run in sorted(runs)[:-KEEP] for name in runs[run]]


def update(key, folder=None):
    from botocore.exceptions import ClientError
    kind, model, credit = MODELS[key]
    t0, source = time.time(), kind()
    run = source.latest()
    run_utc, index = run.strftime('%Y-%m-%dT%H:%MZ'), f'wind_{key}_meta.json'
    s3 = None if folder else r2_client()
    if s3:
        try:
            online = json.loads(s3.get_object(Bucket=BUCKET, Key=index)['Body'].read())
            if online['run_utc'] >= run_utc:
                return f'{key} {run_utc} staat al online'
        except ClientError as error:
            if error.response['Error']['Code'] not in ('NoSuchKey', '404'):
                raise
    if hasattr(source, 'open'):
        source.open(run)
    with ThreadPoolExecutor(source.workers) as pool:
        data = dict(zip(FIELDS, map(np.stack, zip(*pool.map(lambda h: source.fields(run, h), source.steps)))))
    for name, values in data.items():
        low, high = LIMITS.get(name, (-130, 130))
        if not np.isfinite(values).all() or values.min() < low or values.max() > high:
            raise RuntimeError(f'Ongeldige waarden {name}: {values.min()} tot {values.max()}')
    most = np.maximum.accumulate(data['stoot'], axis=0) * 3.6
    make = {
        'stootmax': (byte(most, 1)[:, None], {'scale': 1, 'label': 'Hoogste windstoot op 10 m sinds de start van de run (km/u)'}),
        'wind100': (vector(data['u100'], data['v100'], 4), {'scale': 4, 'label': 'Wind op 100 m (m/s en richting)'}),
        'druk': (word(data['druk'], .02, 900)[:, None], {'step': .02, 'offset': 900, 'label': 'Luchtdruk op zeeniveau (hPa)'}),
        'wind300': (vector(data['u300'], data['v300'], 2), {'scale': 2, 'label': 'Wind op 300 hPa (m/s en richting)'}),
        'hoogte300': (word(data['z300'], .05, 700)[:, None], {'step': .05, 'offset': 700, 'label': 'Hoogte van het 300 hPa-vlak (dam)'}),
    }
    files, parameters = {}, {}
    for name, (values, info) in make.items():
        file = f'wind_{key}_{run:%Y%m%d%H}_{name}.bin'
        files[file], offsets = blocks(values)
        parameters[name] = {'file': file, 'components': values.shape[1], 'offsets': offsets, **info}
    grid = {'lat_min': SOUTH, 'lat_max': NORTH, 'lon_min': WEST, 'lon_max': EAST, **source.grid}
    meta = {'model': model, 'run_utc': run_utc,
            'bijgewerkt': datetime.now(timezone.utc).isoformat(timespec='seconds'),
            'tijden_utc': [(run + timedelta(hours=h)).strftime('%Y-%m-%dT%H:%MZ') for h in source.steps],
            'grid': grid, 'parameters': parameters, 'source': credit}
    files[index] = json.dumps(meta, separators=(',', ':')).encode()  # als laatste: dan staan de velden er al
    if folder:
        os.makedirs(folder, exist_ok=True)
        for file, body in files.items():
            with open(os.path.join(folder, file), 'wb') as f:
                f.write(body)
    else:
        for file, body in files.items():
            extra = dict(ContentType='application/json', CacheControl='no-cache') if file == index else dict(ContentType='application/octet-stream')
            s3.put_object(Bucket=BUCKET, Key=file, Body=body, **extra)
        for file in outdated(key, [o['Key'] for o in s3.list_objects_v2(Bucket=BUCKET, Prefix=f'wind_{key}_').get('Contents', [])]):
            s3.delete_object(Bucket=BUCKET, Key=file)
    size = sum(map(len, files.values())) / 1e6
    return (f"{key} {meta['run_utc']}: {len(source.steps)} tijden, {time.time() - t0:.0f} s, {size:.0f} MB, stoot {most.max():.0f} km/u, "
            f"100 m {np.hypot(data['u100'], data['v100']).max() * 3.6:.0f} km/u, 300 hPa {np.hypot(data['u300'], data['v300']).max() * 1.944:.0f} kt, "
            f"druk {data['druk'].min():.0f}-{data['druk'].max():.0f}, hoogte {data['z300'].min():.0f}-{data['z300'].max():.0f}")


def main(args):
    folder = args[args.index('--map') + 1] if '--map' in args else None
    failed = False
    for key in (a for a in args if a in MODELS):
        stamp = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
        try:
            print(stamp, update(key, folder), flush=True)
        except Exception as error:  # het andere model gaat gewoon door
            failed = True
            print(stamp, key, 'MISLUKT:', repr(error)[:300], flush=True)
    return failed


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
