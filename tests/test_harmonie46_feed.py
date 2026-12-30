"""Vierluikfeed: lege neerslagcellen en runs zonder neerslag."""
import base64, gzip, json, struct, sys, tempfile, unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent .parent / 'scripts/modelkaarten_benelux'))
import regional_frames as R
import knmi_levels, dwd_levels

G = dict(n_lat=8, n_lon=9, lat_min=48., lat_max=55., lon_min=1., lon_max=9.)
RUN = datetime(2026, 12, 28, 11, tzinfo=timezone.utc)


def maak(map_, controle, uren=4):
    par = {}
    namen = dict(temp=1, dauwpunt=1, wind=2, windstoten=2, bewolking=3, zicht=1, druk=1, neerslag=1, cumul=1)
    for naam, nc in namen.items():
        if controle and controle['status'] == 'weg' and naam in ('neerslag', 'cumul'):
            continue
        v = np.full((uren, nc, 8, 9), 1 if naam in ('neerslag', 'cumul') else 0.5, '<f4')
        (map_/f'{naam}.bin').write_bytes(struct.pack('<4HB7x', 8, 9, uren, nc, 0) + v.tobytes())
        par[naam] = dict(file=f'{naam}.bin', components=nc, grid=G)
    meta = dict(run_utc='2026-12-28T11:00:00Z', grid=G, parameters=par,
                tijden=[(RUN+timedelta(hours=i+1)).isoformat() for i in range(uren)])
    if controle:
        meta['neerslag_controle'] = controle
    (map_/'harmonie46_canvas_meta.json').write_text(json.dumps(meta))


def velden(stap):
    raw = gzip.decompress(base64.b64decode(stap['data']))
    n = R.GRID['w']*R.GRID['h']
    return {k: np.frombuffer(raw, 'u1')[i*n:(i+1)*n].reshape(R.GRID['h'], R.GRID['w']) for i, k in enumerate(stap['keys'])}


class Feed(unittest.TestCase):
    def bouw(self, controle, fase=False):
        with tempfile.TemporaryDirectory() as d:
            d = Path(d); maak(d, controle)
            extra = {}
            if fase:
                (d/'cache').mkdir()
                vorm = (R.GRID['h'], R.GRID['w'])
                extra = {RUN+timedelta(hours=i+1): {k: np.full(vorm, float(i+1) if j == 0 else 0.) for j, k in enumerate(knmi_levels.PHASE_COMPONENTS)} for i in range(4)}
            with mock.patch.object(dwd_levels, 'cached_model_fields', return_value=extra):
                return R.native_model(d, 'harmonie46', cache_dir=d/'cache')['steps']

    def test_lege_cel_blijft_leeg(self):
        # Cel (rij 4, kolom 4) ligt op 52 graden NB, 5 graden OL.
        s = [velden(x) for x in self.bouw({'status': 'deels', 'ontbrekend': {'2': [4*9+4]}}, fase=True)]
        y, x = round((R.GRID['lat0']-52)/-R.GRID['dy']), round((5-R.GRID['lon0'])/R.GRID['dx'])
        self.assertEqual([int(v['rain'][y, x]) == 255 for v in s], [False, True, False, False])
        self.assertEqual([int(v['ptot'][y, x]) == 255 for v in s], [False, True, True, True])
        self.assertEqual([int(v['ptype'][y, x]) for v in s], [1, 8, 1, 1])
        self.assertTrue(all((v['rain'] != 255).any() for v in s))

    def test_run_zonder_neerslag(self):
        for stap in self.bouw({'status': 'weg'}, fase=True):
            self.assertTrue(stap['rainMissing'])
            self.assertFalse({'rain', 'ptot'} & set(stap['keys']))
            self.assertTrue({'t2m', 'tcc', 'vis'} <= set(stap['keys']))
            self.assertNotIn('ptypeSource', stap)

    def test_goede_run_ongewijzigd(self):
        self.assertEqual(self.bouw(None), self.bouw({'status': 'goed'}))

    def test_foute_lijst_geweigerd(self):
        with self.assertRaises(ValueError):
            self.bouw({'status': 'deels', 'ontbrekend': {'2': [999]}})


if __name__ == '__main__':
    unittest.main()
