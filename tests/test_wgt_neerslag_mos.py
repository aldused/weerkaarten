"""Lokale tests zonder modeldownloads of toegang tot de productiearchieven."""
import base64
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import wgt_neerslag_mos as mos


class Kans:
    def predict_proba(self, x):
        # Eén uitkomst per volledig etmaal.
        return np.tile([.2, .8], (len(x), 1))


class NeerslagTest(unittest.TestCase):
    def test_period_sums(self):
        for day, night in [("2026-03-29", 5), ("2026-10-25", 7), ("2026-12-17", 6)]:
            start, end = mos.boundaries(pd.Timestamp(day, tz=mos.ZONE), 1)
            ends = mos.endpoints(start, end)
            rain = np.ones((2, len(ends)))
            rain[1, night] = np.nan
            parts = mos.period_sums(rain, ends)
            self.assertEqual([v[0] for v in parts.values()], [night, 6, 6, 6])
            self.assertTrue(np.isnan(parts["ochtend"][1]))
            self.assertEqual(parts["nacht"][1], night)

    def setUp(self):
        self.params = {"snow": Kans(), "rain": {("a", 0): (.8, 3.), ("b", 0): (1., 1.)}}
        self.t = np.zeros((2, 24))
        self.rr = np.ones_like(self.t)
        self.lead = np.arange(1, 25, dtype=float)
        self.radar = np.full_like(self.t, np.nan)

    def inputs(self, rr):
        return self.t, self.t - 1, rr, self.lead

    def test_calendar(self):
        for day, expected in [("2026-03-29", 23), ("2026-10-25", 25), ("2026-12-17", 24)]:
            start, end = mos.boundaries(pd.Timestamp(day, tz="UTC"), 1)
            hours = mos.endpoints(start, end)
            self.assertEqual(len(hours), expected)
            self.assertEqual(hours[0], start + mos.ONE)
            self.assertEqual(hours[-1], end)
            self.assertTrue(np.all(np.diff(hours.asi8) == np.diff(hours.asi8)[0]))
        self.assertEqual(str(mos.boundaries(pd.Timestamp("2026-12-13T23:00Z"))[0].date()), "2026-12-14")

    def test_knmi_trace_missing_and_last_hour(self):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / "uren.zip"
            with zipfile.ZipFile(path, "w") as archive:
                archive.writestr("uur.txt", "# STN,YYYYMMDD, HH, RH, S\n"
                                 "260,20261213,22, -1, 0\n260,20261213,23, , \n260,20261213,24, 21, 1\n")
            series = mos.observations(path)
            self.assertEqual(series.index[-1], pd.Timestamp("2026-12-14T00:00Z"))
            self.assertEqual(series.rain.iloc[0], 0.)
            self.assertTrue(series.iloc[1].isna().all())
            self.assertEqual(series.rain.iloc[-1], 2.1)
            self.assertEqual(series.snow.iloc[-1], 1)

    def test_one_snow_event_on_correct_local_day(self):
        with tempfile.TemporaryDirectory() as root:
            dest = Path(root) / "cache/hindcast"
            dest.mkdir(parents=True)
            hours = pd.date_range("2026-12-13T23:00Z", periods=73, freq="h")
            obs = pd.DataFrame({"snow": np.zeros(len(hours))}, index=hours)
            obs.iloc[24] = 1  # 24:00 NL op 14 december
            obs.iloc[55] = np.nan  # Onvolledige laatste dag niet als sneeuwvrij trainen
            pd.DataFrame(dict(t2_d0=0., td_d0=-1., rr_d0=.5), index=hours).to_pickle(dest / "icon_d2_260.pkl")
            frame = mos.snow_samples(Path(root), {260:obs})
            self.assertEqual(frame.day.tolist(), ["2026-12-14", "2026-12-15"])
            self.assertEqual(frame.snow.tolist(), [1., 0.])

    def test_weighted_mix_radar_once_and_cell_gap(self):
        second = self.rr * 2
        second[1, 0] = np.nan
        self.radar[0, 0] = 3.5
        mm, p, _, _ = mos.daily_mix({"a":self.inputs(self.rr),"b":self.inputs(second)}, self.params, self.radar)
        pure = (.8 * 3 + 2) / 4
        np.testing.assert_allclose(mm, [3.5 + 23 * pure, .8 + 23 * pure])
        np.testing.assert_allclose(p, .8)

    def test_missing_interval_or_analysis_hour_is_not_zero(self):
        self.rr[0, 0] = np.nan
        self.rr[1, :] = 0.
        mm, p, *_ = mos.daily_mix({"a":self.inputs(self.rr)}, self.params, self.radar)
        self.assertTrue(np.isnan(mm[0]) and np.isnan(p[0]))
        self.assertEqual(mm[1], 0.)
        self.lead[0] = 0
        mm, p, *_ = mos.daily_mix({"a":self.inputs(self.rr)}, self.params, self.radar)
        self.assertTrue(np.isnan(mm).all() and np.isnan(p).all())
        self.radar[:, 0] = 1.
        mm, p, *_ = mos.daily_mix({"a":self.inputs(self.rr)}, self.params, self.radar)
        np.testing.assert_allclose(mm, [1. + 23 * .8, 1.])
        self.assertTrue(np.isnan(p).all())

    def test_humidity_and_temperature_at_time_of_precipitation(self):
        self.t[:, :12] = 6.
        self.rr[0, 12:] = 0.
        self.rr[1, :12] = 0.
        ok, predictors = mos.snow_features(self.t, self.t-1, self.rr)
        self.assertTrue(ok.all())
        np.testing.assert_allclose(predictors[:, 6], [6., 0.])
        np.testing.assert_allclose(predictors[:, 7], [5., -1.])

    def test_ensemble_has_one_vote_and_replaces_ifs_only_where_complete(self):
        fields = {"ecmwf_ifs":self.inputs(self.rr), "a":self.inputs(self.rr)}
        mm, p, _, _ = mos.daily_mix(fields, self.params, self.radar, np.array([.2, np.nan]))
        np.testing.assert_allclose(p, [.5, .8])
        np.testing.assert_allclose(mm, 24 * .8)

    def test_storage_and_limits(self):
        mm = mos.encode([0., .05, .25, 82.4, -1., np.nan])
        pct = mos.encode([0., .005, .125, 1., 1.01, np.nan], True)
        np.testing.assert_array_equal(np.frombuffer(base64.b64decode(mm), "<i2"), [0,1,3,824,-32768,-32768])
        np.testing.assert_array_equal(np.frombuffer(base64.b64decode(pct), "u1"), [0,1,13,100,255,255])

    def test_missing_radar_frame_requires_full_model_hour(self):
        from accumulatie.periode import umin
        hour = pd.Timestamp("2026-12-14T08:00Z")
        k = umin(hour.to_pydatetime())
        frames = {i: (np.array([[10, 10]], dtype=np.uint16), "rt", {}) for i in range(k-55, k+61, 5)}
        frames[k-5][0][0, 1] = 65534
        del frames[k+5]
        with patch("accumulatie.opslag.Archief") as archive, patch("accumulatie.raster.cel_van_lonlat",
                return_value=(np.array([0, 0, -1]), np.array([0, 1, -1]))):
            archive.return_value.frames_tussen.return_value = frames
            observed = mos.radar(hour + mos.ONE, pd.date_range(hour, periods=3, freq="h"),
                                 np.zeros(3), np.zeros(3))
        self.assertAlmostEqual(observed[0, 0], 1.2)
        self.assertTrue(np.isnan(observed[1:, 0]).all())
        self.assertTrue(np.isnan(observed[:, 1:]).all())


if __name__ == "__main__":
    unittest.main()
