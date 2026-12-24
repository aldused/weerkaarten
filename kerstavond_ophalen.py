"""Werk kerstavond_data.js bij met KNMI-uurmetingen. Gebruik --alles voor herbouw."""
import json
import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import requests
from feestdagen_ophalen import STATIONS

BESTAND = Path(__file__).with_name("kerstavond_data.js")
PREFIX = "const KERSTAVOND_DATA = "
URL = "https://www.daggegevens.knmi.nl/klimatologie/uurgegevens"


def lees_uur(tekst, jaar):
    # 24 december 23:00 Nederlandse wintertijd = 22:00 UTC. T in tienden °C.
    metingen = {}
    for regel in tekst.splitlines():
        if not regel.strip() or regel.lstrip().startswith("#"):
            continue
        nr, datum, uur, temp = (v.strip() for v in regel.split(","))
        if datum != f"{jaar}1224" or uur != "22":
            raise ValueError(f"Onverwacht meetmoment {datum} {uur}")
        if temp and int(nr) in STATIONS and not STATIONS[int(nr)].get("csv"):
            metingen[str(int(nr))] = int(temp) / 10
    return metingen


def ophalen(jaar):
    tijd = f"{jaar}122422"
    antwoord = requests.post(URL, data=dict(stns="ALL", vars="T", start=tijd, end=tijd), timeout=30)
    antwoord.raise_for_status()
    return lees_uur(antwoord.text, jaar)


def bijwerken(alles=False):
    nu = datetime.now(ZoneInfo("Europe/Amsterdam"))
    laatste = nu.year if (nu.month, nu.day) >= (12, 25) else nu.year - 1
    data = {}
    if BESTAND.exists():
        data = json.loads(BESTAND.read_text().removeprefix(PREFIX).strip().rstrip(";"))["data"]
    start = 1951 if alles or not data else max(int(j) for reeks in data.values() for j in reeks)
    for jaar in range(start, laatste + 1):
        metingen = ophalen(jaar)
        if not metingen:
            raise ValueError(f"Geen uurmetingen voor {jaar}")
        for nr, temp in metingen.items():
            data.setdefault(nr, {})[str(jaar)] = temp
    archief = dict(gegenereerd=nu.date().isoformat(), data=data)
    BESTAND.write_text(PREFIX + json.dumps(archief, sort_keys=True, separators=(",", ":")) + ";\n")


if __name__ == "__main__":
    bijwerken("--alles" in sys.argv)
