"""Onthoud afgekeurde runs en houd een compact, lang bewaard verwerkingslog bij."""
from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from pathlib import Path


class RunAfgekeurd(RuntimeError):
    """De inhoud van het KNMI-bestand is onbruikbaar; opnieuw ophalen helpt niet."""


class Administratie:
    MAX_AFGEKEURD = 50
    MAX_REGELS = 5000    # hooguit enkele regels per run: ruim een half jaar

    def __init__(self, map_: Path, prefix: str):
        self.bestand = map_ / f"{prefix}_afgekeurd.json"
        self.logbestand = map_ / f"{prefix}_verwerking.log"

    def _lees(self) -> dict:
        try:
            inhoud = json.loads(self.bestand.read_text(encoding="utf-8"))
            return inhoud if isinstance(inhoud, dict) else {}
        except (FileNotFoundError, ValueError):
            return {}

    def reden(self, bestand: dict) -> str | None:
        """Reden van een eerdere afkeuring; None als KNMI het bestand opnieuw heeft geleverd."""
        eerder = self._lees().get(bestand["filename"])
        if eerder and (eerder["size"], eerder["lastModified"]) == (bestand["size"], bestand["lastModified"]):
            return eerder["reden"]
        return None

    def keur_af(self, bestand: dict, reden: str) -> None:
        alles = self._lees()
        alles[bestand["filename"]] = {"size": bestand["size"], "lastModified": bestand["lastModified"], "reden": reden}
        self._schrijf(self.bestand, json.dumps(dict(sorted(alles.items())[-self.MAX_AFGEKEURD:]), indent=2, ensure_ascii=False))

    def log(self, run: str, uitkomst: str, toelichting: str = "") -> None:
        regel = " | ".join(x for x in (datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), run, uitkomst,
                                       " ".join(toelichting.split())) if x)
        try:
            regels = self.logbestand.read_text(encoding="utf-8").splitlines()
        except FileNotFoundError:
            regels = []
        self._schrijf(self.logbestand, "\n".join([*regels, regel][-self.MAX_REGELS:]) + "\n")

    @staticmethod
    def _schrijf(pad: Path, tekst: str) -> None:
        tijdelijk = pad.with_name(pad.name + ".tmp")
        tijdelijk.write_text(tekst, encoding="utf-8")
        os.replace(tijdelijk, pad)
