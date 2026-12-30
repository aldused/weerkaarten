import gzip
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import windkaarten as w  # noqa: E402
from test_momentregen import grib1  # noqa: E402


def grib2(category, number, surface, level, factor=0):
    head = bytearray(640)
    head[:4], head[7], head[8:16] = b'GRIB', 2, (7000).to_bytes(8, 'big')
    head[16:21] = (21).to_bytes(4, 'big') + b'\x01'
    head[37:42] = (58).to_bytes(4, 'big') + b'\x04'
    head[46], head[47], head[59], head[60], head[61:65] = category, number, surface, factor, level.to_bytes(4, 'big')
    return bytes(head)


class Velden(unittest.TestCase):
    def test_cy43(self):
        self.assertEqual(w.Package.wanted(grib1(33, 105, 100)), (5000, 'u100'))
        self.assertEqual(w.Package.wanted(grib1(6, 100, 300)), (5000, 'z300'))
        for head in (grib1(33, 105, 50), grib1(33, 100, 500), grib1(6, 105, 0)):
            self.assertIsNone(w.Package.wanted(head)[1])

    def test_cy46(self):
        self.assertEqual(w.Package.wanted(grib2(2, 2, 103, 100)), (7000, 'u100'))
        self.assertEqual(w.Package.wanted(grib2(2, 3, 100, 30000)), (7000, 'v300'))
        self.assertEqual(w.Package.wanted(grib2(3, 0, 101, 2**32 - 1, 255)), (7000, 'druk'))
        self.assertIsNone(w.Package.wanted(grib2(2, 2, 100, 50000))[1])


class Raster(unittest.TestCase):
    def test_terugdraaien(self):
        """Een zuivere westenwind blijft een westenwind, ook via het gedraaide raster."""
        source = dict(lat_min=-13.6, lat_max=14.55, lon_min=-13.5, lon_max=20.25, n_lat=564, n_lon=676)
        target = dict(lat_min=49, lat_max=56, lon_min=0, lon_max=11.28, n_lat=30, n_lon=30)
        pole = (-35.0, -8.0)
        regrid = w.Regrid(source, pole, target)
        self.assertGreater(np.degrees(np.abs(np.arcsin(regrid.sin)).max()), 10)
        regrid.value = lambda field: field
        u, v = regrid.wind(10 * regrid.cos, 10 * regrid.sin)
        self.assertTrue(np.allclose(u, 10) and np.allclose(v, 0))
        self.assertTrue(np.allclose(w.turn(np.array(55.), np.array(-8.), pole), (0, 0), atol=1e-9))


class Opslag(unittest.TestCase):
    def test_windvector(self):
        speed, heading = w.vector(np.array([[[10.]]]), np.array([[[0.]]]), 4)[0]
        self.assertEqual((speed.item(), heading.item()), (40, 64))

    def test_blokken_los_leesbaar(self):
        data = np.arange(12, dtype=np.uint8).reshape(3, 1, 2, 2)
        body, at = w.blocks(data)
        self.assertEqual(gzip.decompress(body[at[1]:at[2]]), data[1].tobytes())
        self.assertEqual(at[-1], len(body))

    def test_opruimen_raakt_alleen_eigen_oude_runs(self):
        runs = [f'wind_harmonie_202612300{n}_druk.bin' for n in range(5)]
        other = ['wind_harmonie_meta.json', 'wind_harmonie46_2026123000_druk.bin', 'wind_harmonie_oud.bin']
        self.assertEqual(w.outdated('harmonie', runs + other), runs[:2])


if __name__ == '__main__':
    unittest.main()
