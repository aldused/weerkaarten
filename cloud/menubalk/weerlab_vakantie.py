#!/usr/bin/env python3
"""Weerlab Vakantie — menubalk-app voor de Mac Studio en de MacBook.

Toont in de menubalk of de vakantieserver draait en of er taken mislukken, en zet hem aan of uit.
Alle echte werk doet ../vakantie.sh; deze app is alleen de knoppen eromheen.

Installeren: bash cloud/menubalk/installeer.sh
"""
from __future__ import annotations

import json
import shlex
import socket
import subprocess
import threading
from pathlib import Path

import rumps

HIER = Path(__file__).resolve().parent
VAKANTIE = HIER.parent / "vakantie.sh"
INSTELLINGEN = Path.home() / ".weerlab-cloud" / "instellingen"
HANDLEIDING = "https://github.com/aldused/weerkaarten/blob/main/cloud/README.md"
VERVERS_SEC = 300


def lees_instellingen() -> dict[str, str]:
    out: dict[str, str] = {}
    if INSTELLINGEN.exists():
        for regel in INSTELLINGEN.read_text().splitlines():
            regel = regel.split("#", 1)[0].strip()
            if "=" in regel:
                k, v = regel.split("=", 1)
                out[k.strip()] = v.strip().strip('"')
    return out


def deze_mac() -> str:
    try:
        return subprocess.run(["scutil", "--get", "ComputerName"], capture_output=True, text=True).stdout.strip()
    except OSError:
        return socket.gethostname()


def in_terminal(opdracht: str) -> None:
    """Lange klussen (aan/uit/bouw) in Terminal, zodat je de voortgang ziet."""
    script = f"cd {shlex.quote(str(HIER.parent))} && {opdracht}"
    applescript = f'tell application "Terminal" to do script {json.dumps(script)}\ntell application "Terminal" to activate'
    subprocess.run(["osascript", "-e", applescript], check=False)


def vakantie(*args: str, timeout: int = 90) -> str:
    r = subprocess.run(["/bin/bash", str(VAKANTIE), *args], capture_output=True, text=True, timeout=timeout)
    return (r.stdout or "") + (r.stderr if r.returncode else "")


class App(rumps.App):
    def __init__(self) -> None:
        super().__init__("Weerlab", title="☁︎ …", quit_button=None)
        self.status: dict = {}
        self.vorige_mislukt = 0
        self.regel = rumps.MenuItem("Status ophalen…")
        self.aan = rumps.MenuItem("Vakantieserver aanzetten…", callback=self.zet_aan)
        self.uit = rumps.MenuItem("Vakantieserver uitzetten…", callback=self.zet_uit)
        self.mislukt = rumps.MenuItem("Mislukte taken bekijken", callback=self.toon_mislukt)
        self.herstart = rumps.MenuItem("Taak herstarten…", callback=self.herstart_taak)
        self.inloggen = rumps.MenuItem("Inloggen op de server (Terminal)", callback=lambda _: in_terminal("./vakantie.sh ssh"))
        self.menu = [
            self.regel,
            None,
            self.aan,
            self.uit,
            None,
            self.mislukt,
            self.herstart,
            self.inloggen,
            None,
            rumps.MenuItem("Vernieuwen", callback=lambda _: self.ververs()),
            rumps.MenuItem("Eerste keer inrichten (bouw)…", callback=self.bouw),
            rumps.MenuItem("Handleiding", callback=lambda _: subprocess.run(["open", HANDLEIDING])),
            None,
            rumps.MenuItem("Stop deze app", callback=rumps.quit_application),
        ]
        self.hoofd = lees_instellingen().get("HOOFD_MAC", "")
        self.op_hoofdmac = not self.hoofd or self.hoofd == deze_mac()
        # rumps kent geen 'uitgeschakeld'; een item zonder callback is grijs. Bewaar daarom de echte callbacks.
        self.alleen_als_aan = {item: item.callback for item in (self.mislukt, self.herstart, self.inloggen)}
        self._nieuw = False
        # macOS staat UI-wijzigingen alleen toe vanaf de hoofdthread: de achtergrondthread zet een vlag,
        # deze timer (hoofdthread) werkt het menu bij.
        rumps.Timer(self._misschien_tonen, 1).start()
        rumps.Timer(lambda _: self.ververs(), VERVERS_SEC).start()
        self.ververs()

    # ---- status ----
    def ververs(self) -> None:
        threading.Thread(target=self._haal_status, daemon=True).start()

    def _haal_status(self) -> None:
        tekst = ""
        try:
            tekst = (vakantie("status-json").strip().splitlines() or [""])[-1]
            st = json.loads(tekst)
        except json.JSONDecodeError:
            st = {"fout": tekst[:120] or "geen antwoord van vakantie.sh"}
        except Exception as e:  # noqa: BLE001 — elke fout gewoon tonen
            st = {"fout": str(e)[:120]}
        self.status = st
        self._nieuw = True

    def _misschien_tonen(self, _) -> None:
        if self._nieuw:
            self._nieuw = False
            self._toon()

    def _toon(self) -> None:
        st = self.status
        if "fout" in st:
            self.title, self.regel.title = "☁︎ ?", f"Status onbekend: {st['fout']}"
        elif st.get("server") == "uit":
            self.title = "☁︎ uit"
            klaar = "basis klaar" if st.get("snapshot") else "nog niet ingericht (bouw)"
            self.regel.title = f"Vakantieserver uit — {klaar}"
        else:
            n = int(st.get("mislukt", 0))
            self.title = f"☁︎ aan ⚠︎{n}" if n else "☁︎ aan"
            self.regel.title = (f"Vakantieserver aan — {st.get('type')} · taken {st.get('taken')} · "
                                f"{n} mislukt · schijf {st.get('schijf')}%")
            if n > self.vorige_mislukt:
                rumps.notification("Weerlab", "Taak mislukt op de vakantieserver", f"{n} taak/taken mislukt. Klik in de menubalk voor details.")
            self.vorige_mislukt = n
        draait = st.get("server") == "aan"
        alleen_hoofd = "" if self.op_hoofdmac else f" (alleen op {self.hoofd})"
        self.aan.title = "Vakantieserver aanzetten…" + alleen_hoofd
        self.uit.title = "Vakantieserver uitzetten…" + alleen_hoofd
        self.aan.set_callback(self.zet_aan if (not draait and self.op_hoofdmac) else None)
        self.uit.set_callback(self.zet_uit if (draait and self.op_hoofdmac) else None)
        for item, cb in self.alleen_als_aan.items():
            item.set_callback(cb if draait else None)

    # ---- knoppen ----
    def zet_aan(self, _) -> None:
        if rumps.alert("Vakantieserver aanzetten?",
                       "De taken op deze Mac gaan uit en de server neemt het over. "
                       "Dit duurt 10 à 30 minuten; Terminal toont de voortgang.",
                       ok="Aanzetten", cancel="Annuleren") == 1:
            in_terminal("./vakantie.sh aan")

    def zet_uit(self, _) -> None:
        if rumps.alert("Vakantieserver uitzetten?",
                       "Nieuwe data gaat terug naar deze Mac, de taken hier gaan weer aan en de server wordt verwijderd.",
                       ok="Uitzetten", cancel="Annuleren") == 1:
            in_terminal("./vakantie.sh uit")

    def bouw(self, _) -> None:
        if rumps.alert("Eerste keer inrichten?",
                       "Maakt een server, installeert alles, kopieert je bestanden en bewaart een kopie. "
                       "Duurt 1 à 3 uur. Alleen nodig bij de eerste keer of na grote wijzigingen.",
                       ok="Starten", cancel="Annuleren") == 1:
            in_terminal("./vakantie.sh bouw")

    def toon_mislukt(self, _) -> None:
        lijst = vakantie("mislukt").strip() or "Geen mislukte taken."
        rumps.alert("Mislukte taken", lijst)

    def herstart_taak(self, _) -> None:
        w = rumps.Window("Welke taak? (bijv. radar, actueel, harmonie-poll)", "Taak herstarten",
                         ok="Herstarten", cancel="Annuleren", dimensions=(260, 24))
        r = w.run()
        taak = r.text.strip()
        if r.clicked and taak:
            rumps.alert("Taak herstarten", vakantie("herstart", taak) or f"{taak} gestart.")


if __name__ == "__main__":
    App().run()
