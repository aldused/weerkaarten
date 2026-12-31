import importlib.util, struct, tempfile, unittest
from pathlib import Path
import numpy as np
spec=importlib.util.spec_from_file_location("arome",Path(__file__).resolve().parents[1]/"scripts/arome_native_update.py")
a=importlib.util.module_from_spec(spec);spec.loader.exec_module(a)

class AromeNativeTests(unittest.TestCase):
    def test_retention_protects_current_unknown_and_future_directories(self):
        names=['2026102400','2026102403','2026102406','2026102409','2026102412','BACKUP WEERLAB','2026130100','2026102406/nested']
        self.assertEqual(a.old_runs(names,2,'2026102409'),['2026102400','2026102403'])
        self.assertEqual(a.old_runs(names,8,'2026102409'),[])
        self.assertEqual(a.old_runs(['2026102403'],2,'2026102403'),[])

    def test_accumulations_and_missing_cells(self):
        x=np.array([[[0,np.nan]],[[2,np.nan]],[[5,np.nan]]],dtype="float32")
        y=a.hourly_accumulation(x)
        np.testing.assert_allclose(y[:,0,0],[0,2,3]);self.assertTrue(np.isnan(y[:,0,1]).all())
        with self.assertRaises(ValueError):a.hourly_accumulation(np.array([0,2,0],dtype="float32"))
    def test_solar_rounding_tolerance_keeps_real_reset_guard(self):
        np.testing.assert_allclose(a.hourly_accumulation(np.array([0,10000,9608],dtype="float32"),3600,.25),[0,10000/3600,0])
        with self.assertRaises(ValueError):a.hourly_accumulation(np.array([0,10000,0],dtype="float32"),3600,.25)
    def test_binary_time_component_order_and_nan(self):
        x=np.array([[[1,2]],[[3,np.nan]]],dtype="float32")
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"x.bin";a.write_bin(p,(x,x+10));b=p.read_bytes()
        self.assertEqual(struct.unpack("<HHHH",b[:8]),(1,2,2,2))
        np.testing.assert_allclose(np.frombuffer(b[16:],dtype="<f4"),[1,2,11,12,3,np.nan,13,np.nan],equal_nan=True)
    def test_dewpoint_saturation_and_missing(self):
        np.testing.assert_allclose(a.dewpoint(np.array([10,20,np.nan]),np.array([100,50,90])),[10,9.2611,np.nan],atol=.001,equal_nan=True)
    def test_hourly_phase_distinguishes_rain_snow_mix_and_graupel(self):
        r=np.array([1.,0.,.5,.9,0.,0.,np.nan,.98,0.])
        sn=np.array([0.,1.,.5,0.,0.,0.,0.,.001,.03])
        g=np.array([0.,0.,0.,.2,1.,0.,0.,.019,.03])
        total=r+sn+g
        np.testing.assert_array_equal(a.precipitation_phase(r,sn,g,total),[1,2,4,9,9,0,8,1,2])
    def test_phase_binary_is_compact_literal_codes(self):
        x=np.array([[[0,1],[2,4]],[[9,8],[1,0]]],dtype=np.uint8)
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'phase.bin';a.write_phase_bin(p,x);b=p.read_bytes()
            self.assertEqual(struct.unpack('<HHHHB',b[:9]),(2,2,2,1,1))
            self.assertEqual(len(b),24)
            np.testing.assert_array_equal(np.frombuffer(b[16:],dtype=np.uint8),x.ravel())
    def test_phase_backfill_upload_only_field_and_metadata(self):
        from unittest.mock import patch
        run=a.datetime(2026,12,31,6,tzinfo=a.UTC)
        meta={'run_utc':'2026-12-31T06:00:00Z','parameters':{'ptype':a.phase_metadata(run)}}
        with patch.object(a,'publish_files') as publish:
            a.publish_phase(Path('/fake'),meta,run)
            publish.assert_called_once_with(Path('/fake'),['arome-native/2026123106/arome_native_data_ptype.bin','arome_native_canvas_meta.json'])
            with self.assertRaises(ValueError):
                a.publish_phase(Path('/fake'),meta,a.datetime(2026,12,31,9,tzinfo=a.UTC))
    def test_frontal_melt_keeps_convective_and_pure_graupel(self):
        rain=np.array([.85,.85,0,.85,.85,.85,.6]);snow=np.array([0,0,0,0,0,0,.3]);graupel=np.array([.15,.15,1,.15,.15,.15,.1]);total=rain+snow+graupel
        t=np.array([2,2,2,7,2,2,2]);td=np.array([1,1,1,6,1,1,1]);cape=np.array([8,250,8,8,np.nan,75,8]);
        np.testing.assert_array_equal(a.precipitation_phase(rain,snow,graupel,total,t,td,cape),[4,9,9,9,9,4,4])
        np.testing.assert_array_equal(a.precipitation_phase(rain,snow,graupel,total),[9,9,9,9,9,9,4])

    def test_dst_repeated_hour_is_unambiguous(self):
        from datetime import datetime,timedelta
        x=datetime(2026,10,25,0,tzinfo=a.UTC)
        labels=[(x+timedelta(hours=h)).astimezone(a.LOCAL).isoformat() for h in range(3)]
        self.assertEqual(len(set(labels)),3);self.assertTrue(labels[0].endswith('+02:00'));self.assertTrue(labels[1].endswith('+01:00'))

if __name__=="__main__":unittest.main()
