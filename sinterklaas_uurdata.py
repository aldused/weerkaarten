"""Lees KNMI-temperaturen van 5 december om 18 en 21 uur Nederlandse tijd."""

import io
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from urllib.error import HTTPError
from urllib.request import urlopen
from zipfile import BadZipFile, ZipFile

BASE = "https://cdn.knmi.nl/knmi/map/page/klimatologie/gegevens/uurgegevens"
HOUR_FIELDS = {"17": "T18", "20": "T21"}


def parse_uurdata(lines):
    waarden = {}
    for regel in lines:
        if b"1205," not in regel:
            continue
        velden = [v.strip() for v in regel.decode("latin-1").split(",")]
        if len(velden) < 8:
            continue
        datum, uur, temperatuur = velden[1:3] + velden[7:8]
        if len(datum) == 8 and datum.isdecimal() and datum.endswith("1205") and uur in HOUR_FIELDS:
            try:
                waarde = int(temperatuur)
            except ValueError:
                continue
            waarden.setdefault(int(datum[:4]), {})[HOUR_FIELDS[uur]] = waarde
    return waarden


def haal_decennium(taak):
    station, start = taak
    try:
        with urlopen(f"{BASE}/uurgeg_{station}_{start}-{start + 9}.zip", timeout=30) as response:
            with ZipFile(io.BytesIO(response.read())) as archief:
                with archief.open(archief.namelist()[0]) as bestand:
                    return parse_uurdata(bestand)
    except HTTPError as exc:
        if exc.code != 404:
            print(f"KNMI-uurgegevens {station} {start}: {exc}")
    except (OSError, ValueError, BadZipFile) as exc:
        print(f"KNMI-uurgegevens {station} {start}: {exc}")
    return {}


def vul_uurdata(data, stations, historisch=False):
    taken = {}
    for station in stations:
        rijen = data.get(str(station), {}).get("Sinterklaas", [])
        jaren = {rij["jaar"]: rij for rij in rijen if rij["jaar"] >= 1951}
        te_controleer = jaren if historisch else jaren.keys() & {date.today().year}
        for jaar in te_controleer:
            if all(jaren[jaar].get(veld) is not None for veld in HOUR_FIELDS.values()):
                continue
            start = ((jaar - 1) // 10) * 10 + 1
            taken[station, start] = jaren

    with ThreadPoolExecutor(max_workers=8) as pool:
        for jaren, waarden in zip(taken.values(), pool.map(haal_decennium, taken)):
            for jaar, velden in waarden.items():
                if jaar in jaren:
                    jaren[jaar].update(velden)
