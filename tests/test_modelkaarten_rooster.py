from pathlib import Path
import sys
import unittest

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts/modelkaarten_benelux'))
from knmi_levels import REACH
from regional_frames import GRID
from ruc_zon import map_indices


def source(step_km):
    """Bronrooster met overal dezelfde afstand in km, dus meer lengtegraden in het noorden."""
    x, lat = np.meshgrid(np.arange(-420, 420, step_km), np.arange(48, 55.5, step_km/111.2))
    return lat.ravel(), (5.05+x/111.2/np.cos(np.radians(lat))).ravel()


class MapIndicesTest(unittest.TestCase):
    def test_pressure_levels_on_5_5_km_leave_no_holes(self):
        lat, lon = source(5.5)
        self.assertGreater((~map_indices(lat, lon, GRID)[1]).sum(), 0)
        self.assertTrue(map_indices(lat, lon, GRID, REACH['P3'])[1].all())

    def test_cells_outside_the_model_domain_stay_empty(self):
        lat, lon = source(5.5)
        keep = lon < 6
        inside = map_indices(lat[keep], lon[keep], GRID, REACH['P3'])[1]
        lons = GRID['lon0'] + np.arange(GRID['w'])*GRID['dx']
        self.assertTrue(inside[:, lons < 5.95].all())
        self.assertFalse(inside[:, lons > 6.1].any())


if __name__ == '__main__':
    unittest.main()
