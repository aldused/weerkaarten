import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import harmonie46_update as h46
from neerslag_controle import controleer, lees_uur, ontbrekende_cellen
from run_administratie import Administratie, RunAfgekeurd

BRON = {"filename": "HARM46_V1_P1_2026122811.tar", "size": 10, "lastModified": "a"}


def sommen(uren=8, zijde=20, per_uur=1.0):
    return [np.full((zijde, zijde), per_uur * i) for i in range(uren)]


class Controle(unittest.TestCase):
    def test_goede_run_blijft_gelijk(self):
        r = controleer(sommen())
        self.assertEqual((r.status, r.cellen), ("goed", 0))
        np.testing.assert_allclose(r.uur, 1)
        np.testing.assert_allclose(r.som[-1], 7)

    def test_afronding_is_geen_fout(self):
        s = sommen(per_uur=0.0)
        s[3] = s[3] - 0.04
        self.assertEqual(controleer(s).status, "goed")

    def test_losse_cel_wordt_leeg_en_niet_droog(self):
        s = sommen()
        s[4][2, 3] -= 3
        r = controleer(s)
        self.assertEqual((r.status, r.cellen, r.uren), ("deels", 1, [4]))
        cel = [u[2, 3] for u in r.uur]
        np.testing.assert_array_equal(np.isnan(cel), [0, 0, 1, 1, 1, 0, 0])
        # Som sinds de start: bekend tot het eerste vervallen uur, daarna nooit meer.
        np.testing.assert_array_equal(np.isnan([v[2, 3] for v in r.som]), [0, 0, 1, 1, 1, 1, 1])
        self.assertEqual(np.isnan(r.uur).sum(), 3)

    def test_schijnpiek_voor_en_na_wordt_niet_als_neerslag_getoond(self):
        for afwijking in (-3, 3):
            s = sommen()
            s[4][5, 5] += afwijking
            self.assertLessEqual(np.nanmax(controleer(s).uur), 1.0001)

    def test_grens_van_een_procent(self):
        s = sommen()                       # 400 cellen: 4 = precies 1%
        s[4].flat[:4] -= 3
        self.assertEqual(controleer(s).status, "deels")
        s[5].flat[10] -= 9                 # vijfde cel, in een ander uur
        self.assertEqual(controleer(s).status, "weg")

    def test_niet_eindige_waarde_is_fout(self):
        s = sommen()
        s[4][0, 0] = np.nan
        self.assertEqual(controleer(s).status, "deels")

    def test_melding_past_in_json(self):
        alles = np.arange(20)
        for fout, status in ((0, "goed"), (1, "deels"), (50, "weg")):
            s = sommen()
            s[4].flat[:fout] -= 3
            tekst = json.loads(json.dumps(h46.rain_report(controleer(s), alles, alles)))
            self.assertEqual((tekst["status"], "melding" in tekst, "ontbrekend" in tekst),
                             (status, status != "goed", status == "deels"))

    def test_lezer_zet_lijst_terug_op_leeg(self):
        s = sommen()
        s[4][2, 3] -= 3
        r = controleer(s)
        meta = {"neerslag_controle": {"ontbrekend": ontbrekende_cellen(r.uur)}}
        self.assertEqual(sorted(meta["neerslag_controle"]["ontbrekend"]), ["3", "4", "5"])
        for lead in range(1, 8):
            np.testing.assert_array_equal(lees_uur(np.nan_to_num(r.uur[lead - 1]), meta, lead), r.uur[lead - 1])
            np.testing.assert_array_equal(lees_uur(np.nan_to_num(r.som[lead - 1]), meta, lead, som=True), r.som[lead - 1])


class Onthouden(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.map = Path(self.tmp.name)

    def start(self, bron, fout=None):
        """Draai main() zonder netwerk; geeft (exitcode, aantal verwerkingen)."""
        with mock.patch.object(h46, "latest_file", return_value=bron), \
             mock.patch.object(h46, "api_key", return_value="x"), \
             mock.patch.object(h46, "process", side_effect=fout) as proces, \
             mock.patch.object(sys, "argv", ["x", "--proef", str(self.map)]):
            try:
                code = h46.main()
            except ConnectionError:
                code = "fout"
            return code, proces.call_count

    def test_afgekeurde_run_wordt_een_keer_opgehaald(self):
        self.assertEqual(self.start(BRON, RunAfgekeurd("stuk")), (1, 1))
        self.assertEqual(self.start(BRON, RunAfgekeurd("stuk")), (10, 0))

    def test_nieuwe_levering_wordt_wel_opgehaald(self):
        self.start(BRON, RunAfgekeurd("stuk"))
        self.assertEqual(self.start({**BRON, "lastModified": "b"}, RunAfgekeurd("stuk")), (1, 1))

    def test_netwerkfout_wordt_niet_onthouden(self):
        self.assertEqual(self.start(BRON, ConnectionError("weg")), ("fout", 1))
        self.assertEqual(self.start(BRON, ConnectionError("weg")), ("fout", 1))
        log = (self.map / "harmonie46_verwerking.log").read_text()
        self.assertEqual(log.count("MISLUKT"), 2)

    def test_run_zonder_neerslag_telt_als_verwerkt(self):
        (self.map / "harmonie46_canvas_meta.json").write_text(json.dumps(
            {"run_utc": "2026-12-28T11:00:00Z", "parameters": {}, "neerslag_controle": {"status": "weg"}}))
        self.assertEqual(self.start(BRON), (10, 0))

    def test_log_en_lijst_blijven_begrensd(self):
        a = Administratie(self.map, "x")
        a.MAX_REGELS = a.MAX_AFGEKEURD = 3
        for i in range(6):
            a.log(f"run{i}", "goed")
            a.keur_af({**BRON, "filename": f"f{i}"}, "stuk")
        self.assertEqual(len(a.logbestand.read_text().splitlines()), 3)
        self.assertEqual(sorted(json.loads(a.bestand.read_text())), ["f3", "f4", "f5"])

    def test_bestand_kiezen_kan_alleen_in_proefmap(self):
        # Geen netwerk of verwerking, ook niet als de controle ooit verdwijnt.
        with mock.patch.object(sys, "argv", ["x", "--bestand", "y.tar"]), mock.patch("sys.stderr"), \
             mock.patch.object(h46, "latest_file", side_effect=AssertionError), \
             mock.patch.object(h46, "process", side_effect=AssertionError), self.assertRaises(SystemExit):
            h46.main()


if __name__ == "__main__":
    unittest.main()
