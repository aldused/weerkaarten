"""Tests voor cloud/launchd_naar_systemd.py.  Draaien: python3 -m unittest discover -s cloud/tests"""
import plistlib
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import launchd_naar_systemd as conv  # noqa: E402

VOORBEELDEN = {
    "nl.edaldus.radar": {
        "Label": "nl.edaldus.radar",
        "ProgramArguments": ["/bin/bash", "-c", 'cd "/Users/aldus/KNMI_Project/weerlab" && /usr/bin/python3 scripts/haal_radar.py'],
        "StartInterval": 300, "RunAtLoad": True,
        "StandardOutPath": "/tmp/radar.log", "StandardErrorPath": "/tmp/radar.err",
    },
    "nl.edaldus.mosmix": {
        "Label": "nl.edaldus.mosmix",
        "ProgramArguments": ["/Users/aldus/KNMI_Project/shell/run_mosmix.sh"],
        "StartCalendarInterval": [{"Hour": 2, "Minute": 40}, {"Hour": 5, "Minute": 40}],
    },
    "nl.edaldus.wgt-uur": {
        "Label": "nl.edaldus.wgt-uur",
        "ProgramArguments": ["/Users/aldus/KNMI_Project/wgt/run_wgt.sh", "uur"],
        "StartCalendarInterval": {"Minute": 25},
    },
    "nl.edaldus.zonuren-kalibratie": {
        "Label": "nl.edaldus.zonuren-kalibratie",
        "ProgramArguments": ["/bin/bash", "/x.sh"],
        "StartCalendarInterval": {"Weekday": 1, "Hour": 4, "Minute": 40},
    },
    "nl.edaldus.bliksem": {
        "Label": "nl.edaldus.bliksem",
        "ProgramArguments": ["/usr/local/bin/python3", "/b.py", "--bbox=1.0,49.5,10.0,54.5"],
        "RunAtLoad": True, "KeepAlive": True, "ThrottleInterval": 30,
    },
    "nl.edaldus.wegdek-roadsurf": {
        "Label": "nl.edaldus.wegdek-roadsurf",
        "ProgramArguments": ["/Library/Frameworks/Python.framework/Versions/3.13/bin/python3", "/r.py", "national"],
        "StartInterval": 900, "WorkingDirectory": "/Users/aldus/KNMI_Project",
        "EnvironmentVariables": {"PATH": "/opt/homebrew/bin:/usr/bin:/bin", "X": "100%"},
        "Nice": 5, "LowPriorityIO": True,
    },
    "nl.edaldus.macbook-check": {"Label": "nl.edaldus.macbook-check", "ProgramArguments": ["/c.sh"], "StartInterval": 3600},
    "com.apple.iets": {"Label": "com.apple.iets", "ProgramArguments": ["/x"], "StartInterval": 1},
}


class Tests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        src = Path(cls.tmp.name, "in"); src.mkdir()
        cls.out = Path(cls.tmp.name, "out")
        for label, d in VOORBEELDEN.items():
            plistlib.dump(d, (src / f"{label}.plist").open("wb"))
        cls.rc = conv.main(["--in", str(src), "--out", str(cls.out)])

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def read(self, name):
        return (self.out / name).read_text()

    def test_geen_fouten(self):
        self.assertEqual(self.rc, 0)

    def test_interval_met_runatload(self):
        t = self.read("weerlab-radar.timer")
        self.assertIn("OnActiveSec=30s", t)
        self.assertIn("OnUnitActiveSec=300s", t)
        s = self.read("weerlab-radar.service")
        self.assertIn("/usr/local/bin/python3 scripts/haal_radar.py", s)
        self.assertNotIn("/usr/bin/python3", s)
        self.assertIn("StandardOutput=append:/tmp/radar.log", s)

    def test_kalender(self):
        t = self.read("weerlab-mosmix.timer")
        self.assertIn("OnCalendar=*-*-* 02:40:00", t)
        self.assertIn("OnCalendar=*-*-* 05:40:00", t)
        self.assertIn("OnCalendar=*-*-* *:25:00", self.read("weerlab-wgt-uur.timer"))
        self.assertIn("OnCalendar=Mon *-*-* 04:40:00", self.read("weerlab-zonuren-kalibratie.timer"))

    def test_keepalive(self):
        s = self.read("weerlab-bliksem.service")
        self.assertIn("Restart=always", s)
        self.assertIn("RestartSec=30", s)
        self.assertIn("WantedBy=weerlab.target", s)
        self.assertFalse((self.out / "weerlab-bliksem.timer").exists())

    def test_python_pad_env_en_nice(self):
        s = self.read("weerlab-wegdek-roadsurf.service")
        self.assertIn('"/usr/local/bin/python3"', s)
        self.assertIn('"PATH=/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin"', s)
        self.assertIn('"X=100%%"', s)
        self.assertIn("WorkingDirectory=/Users/aldus/KNMI_Project", s)
        self.assertIn("Nice=5", s)
        self.assertIn("IOSchedulingClass=idle", s)

    def test_overgeslagen(self):
        self.assertFalse((self.out / "weerlab-macbook-check.service").exists())
        self.assertFalse(any("apple" in p.name for p in self.out.iterdir()))

    def test_quoting(self):
        self.assertEqual(conv.systemd_quote('a"b$c%d'), '"a\\"b$$c%%d"')


if __name__ == "__main__":
    unittest.main()
