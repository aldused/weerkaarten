"""Regressies voor de tijdvensters, windrichting en eenheden in de wind-MOS."""
import sys
import unittest
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import wind_mos as wind


class WindMosTest(unittest.TestCase):
    def test_calendar_nights(self):
        for day, expected in [('2026-03-29', 5), ('2026-10-25', 7)]:
            start = pd.Timestamp(day, tz=wind.TZ).tz_convert('UTC')
            a, b, part = next(wind.windows(start - wind.HOUR))
            self.assertEqual((a, part, (b-a)/wind.HOUR), (start, 'nacht', expected))

    def test_direction(self):
        self.assertAlmostEqual(wind.delta(wind.heading(np.ones(2), np.array([350, 10]))), 0)
        self.assertTrue(np.isnan(wind.heading(np.ones(2), np.array([0, 180]))))
        self.assertTrue(np.isnan(wind.heading(np.zeros(2), np.array([0, 0]))))

    def test_full_period_and_preceding_hour_gust(self):
        times = pd.date_range('2026-12-07 05:00', periods=7, freq='h', tz='UTC')
        source = dict(FF=[18]*6+[40], DD=[360]*7, FX1=[99]+[36]*6, tijden_utc=times)
        issue = '2026-12-07T03:00:00Z'
        product = dict(run=issue, stations={'A':[5,52]}, data={'A':source})
        meta = {'260':dict(lon=5,lat=52)}
        rows = wind.samples(product, meta, {})
        r = rows.iloc[0]
        self.assertEqual((len(rows), r.part,r.speed,r.gust), (1,'ochtend',5,10))
        source['FX1'][6] = None
        self.assertTrue(np.isnan(wind.samples(product, meta, {}).iloc[0].gust))
        source['FF'][2] = None
        self.assertTrue(wind.samples(product, meta, {}).empty)

    def test_stale_station_is_excluded(self):
        j = dict(run='2026-12-07T03:00:00Z',runs={'A':'2026-12-06T15:00:00Z'},
                 stations={'A':[5,52]},data={})
        self.assertTrue(wind.samples(j, {'260':dict(lon=5,lat=52)}, {}).empty)


if __name__ == '__main__':
    unittest.main()
