#!/usr/bin/env python3
"""Centrale toegang tot de KNMI Data Platform-sleutels, zonder sleutels in de code.

Het bestand ~/.config/weerlab/knmi.env (buiten de repo, chmod 600) bevat:
    KNMI_ROTATIE_KEYS=...,...      kommalijst voor de rotatie in knmi_api.py
    KNMI_EDR_KEY=...               scripts die rechtstreeks de EDR API bevragen
    KNMI_OPEN_DATA_KEY=...         scripts die rechtstreeks de Open Data API bevragen

Een sleutel is bij KNMI aan een API gebonden: een EDR-sleutel krijgt 403 op Open
Data en omgekeerd. Dezelfde sleutel mag op meer regels staan; vervang hem dan
overal. Een omgevingsvariabele met dezelfde naam gaat voor op het bestand.

Het bestand wordt door Python zelf gelezen. launchd-jobs hebben een kale
omgeving, dus een `export` in een shellprofiel zou daar niet werken.

Gebruik:
    from knmi_credentials import edr_sleutel               # vanuit scripts/*.py
    from scripts.knmi_credentials import open_data_sleutel # vanuit de repo-root

Controle, toont nooit sleutelwaarden:
    python3 scripts/knmi_credentials.py             # alleen lokaal
    python3 scripts/knmi_credentials.py --online    # een aanvraag per sleutel
"""
from __future__ import annotations

import os
import stat
import sys
from pathlib import Path

NAMEN = ("KNMI_ROTATIE_KEYS", "KNMI_EDR_KEY", "KNMI_OPEN_DATA_KEY")


class KnmiSleutelFout(RuntimeError):
    """Een KNMI-sleutel ontbreekt."""


def bestand_pad() -> Path:
    ander = os.environ.get("WEERLAB_KNMI_ENV")
    return Path(ander) if ander else Path.home() / ".config" / "weerlab" / "knmi.env"


def _lees_bestand(pad: Path) -> dict[str, str]:
    waarden: dict[str, str] = {}
    for regel in pad.read_text(encoding="utf-8").splitlines():
        regel = regel.strip()
        if not regel or regel.startswith("#") or "=" not in regel:
            continue
        naam, waarde = regel.split("=", 1)
        naam = naam.strip().removeprefix("export ").strip()
        if naam in NAMEN:
            waarden[naam] = waarde.strip().strip("\"'")
    return waarden


def _waarde(naam: str) -> str:
    uit_omgeving = os.environ.get(naam, "").strip()
    if uit_omgeving:
        return uit_omgeving
    pad = bestand_pad()
    try:
        waarde = _lees_bestand(pad).get(naam, "")
    except OSError as exc:
        raise KnmiSleutelFout(
            f"{naam} niet gevonden: {pad} is niet leesbaar ({exc.strerror}) "
            "en de omgevingsvariabele is leeg"
        ) from None
    if not waarde:
        raise KnmiSleutelFout(f"{naam} ontbreekt in {pad}")
    return waarde


def rotatie_sleutels() -> list[str]:
    """Alle sleutels voor knmi_api.py, in de volgorde van het bestand."""
    sleutels = [deel.strip() for deel in _waarde("KNMI_ROTATIE_KEYS").split(",") if deel.strip()]
    if not sleutels:
        raise KnmiSleutelFout("KNMI_ROTATIE_KEYS bevat geen sleutels")
    return sleutels


def edr_sleutel() -> str:
    return _waarde("KNMI_EDR_KEY")


def open_data_sleutel() -> str:
    return _waarde("KNMI_OPEN_DATA_KEY")


def _status(url: str, sleutel: str) -> int | str:
    from urllib.error import HTTPError, URLError
    from urllib.request import Request, urlopen

    try:
        with urlopen(Request(url, headers={"Authorization": sleutel}), timeout=20) as antwoord:
            return antwoord.status
    except HTTPError as exc:
        return exc.code
    except (URLError, OSError) as exc:
        return type(exc).__name__


def main() -> int:
    try:
        rotatie, edr, open_data = rotatie_sleutels(), edr_sleutel(), open_data_sleutel()
    except KnmiSleutelFout as exc:
        print(f"FOUT: {exc}", file=sys.stderr)
        return 1
    print(f"KNMI-sleutels gevonden: {len(rotatie)} voor rotatie, EDR en Open Data")

    pad = bestand_pad()
    if pad.exists() and stat.S_IMODE(pad.stat().st_mode) & 0o077:
        print(f"LET OP: {pad} is leesbaar voor anderen; voer uit: chmod 600 {pad}")

    if "--online" not in sys.argv[1:]:
        return 0
    basis = "https://api.dataplatform.knmi.nl"
    edr_url = f"{basis}/edr/v1/collections"
    open_url = f"{basis}/open-data/v1/datasets/harmonie_arome_cy43_p1/versions/1.0/files?maxKeys=1"
    fouten = 0
    for naam, sleutel, urls in (
        [("KNMI_EDR_KEY", edr, {"EDR": edr_url}), ("KNMI_OPEN_DATA_KEY", open_data, {"Open Data": open_url})]
        + [(f"KNMI_ROTATIE_KEYS nr. {i}", s, {"EDR": edr_url, "Open Data": open_url})
           for i, s in enumerate(rotatie, 1)]
    ):
        statussen = {api: _status(url, sleutel) for api, url in urls.items()}
        werkt = 200 in statussen.values()
        fouten += not werkt
        tekst = ", ".join(f"{api} {status}" for api, status in statussen.items())
        print(f"  {naam}: {'in orde' if werkt else 'WERKT NIET'} ({tekst})")
    return 1 if fouten else 0


if __name__ == "__main__":
    sys.exit(main())
