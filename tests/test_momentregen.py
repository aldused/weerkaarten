import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from momentregen import Harmonie, pack, snowfall  # noqa: E402


def grib1(parameter, level_type=105, level=0, tri=0):
    head = bytearray(640)
    head[:8] = b'GRIB' + (5000).to_bytes(3, 'big') + b'\x01'
    head[16], head[17], head[18:20], head[28] = parameter, level_type, level.to_bytes(2, 'big'), tri
    return bytes(head)


def grib2(number, template, surface=1, category=1, discipline=0):
    head = bytearray(640)
    head[:4], head[6], head[7], head[8:16] = b'GRIB', discipline, 2, (7000).to_bytes(8, 'big')
    head[16:21] = (21).to_bytes(4, 'big') + b'\x01'
    head[37:42] = (58).to_bytes(4, 'big') + b'\x04'
    head[44:46], head[46], head[47], head[59] = template.to_bytes(2, 'big'), category, number, surface
    return bytes(head)


class Velden(unittest.TestCase):
    kind = staticmethod(lambda head: Harmonie.kind(None, head))

    def test_cy43(self):
        self.assertEqual(self.kind(grib1(181)), (5000, 'regen'))
        self.assertEqual(self.kind(grib1(184, tri=4)), (5000, 'sneeuwtotaal'))
        self.assertEqual(self.kind(grib1(201, tri=4)), (5000, 'korreltotaal'))
        for head in (grib1(181, tri=4), grib1(201, tri=4, level_type=200), grib1(201, level_type=200), grib1(11)):
            self.assertIsNone(self.kind(head)[1])

    def test_cy46_leden(self):
        for template in (0, 1):
            self.assertEqual(self.kind(grib2(75, template)), (7000, 'korrel'))
        for template in (8, 11):
            self.assertEqual(self.kind(grib2(66, template)), (7000, 'sneeuwtotaal'))
            self.assertEqual(self.kind(grib2(75, template)), (7000, 'korreltotaal'))
        for head in (grib2(65, 11), grib2(66, 1, surface=103), grib2(66, 1, category=0), grib2(66, 1, discipline=2)):
            self.assertIsNone(self.kind(head)[1])


class Opslag(unittest.TestCase):
    def test_radar_lineair_en_neerslag_wortel(self):
        dbz = np.array([-150., 0, 12.3, 60]).reshape(1, 2, 2)
        self.assertTrue(np.allclose(np.frombuffer(pack(dbz, 3, 1)[16:], 'u1') / 3, [0, 0, 12.3, 60], atol=.17))
        self.assertEqual(list(pack(np.array([0., 1, 4, 9]).reshape(1, 2, 2))[16:]), [0, 16, 32, 48])


class Sneeuwval(unittest.TestCase):
    def test_vensters(self):
        out = snowfall(np.array([1., 3, 6, 6]).reshape(4, 1, 1), range(1, 5))
        self.assertEqual(out['sneeuw1'][1].ravel().tolist(), [1, 2, 3, 0])
        self.assertEqual((out['sneeuw3'][0], out['sneeuw3'][1].ravel().tolist()), (3, [0, 0, 6, 5]))
        self.assertEqual(out['sneeuwsom'][1].ravel().tolist(), [1, 3, 6, 6])

    def test_ecmwf_heeft_geen_uurvenster(self):
        out = snowfall(np.array([2., 5]).reshape(2, 1, 1), range(3, 7, 3))
        self.assertNotIn('sneeuw1', out)
        self.assertEqual((out['sneeuw3'][0], out['sneeuw3'][1].ravel().tolist()), (3, [2, 3]))

    def test_dalende_som_wordt_geweigerd(self):
        with self.assertRaises(RuntimeError):
            snowfall(np.array([5., 1]).reshape(2, 1, 1), range(1, 3))


if __name__ == '__main__':
    unittest.main()
