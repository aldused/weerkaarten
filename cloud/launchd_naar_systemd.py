#!/usr/bin/env python3
"""Zet macOS launchd-taken (plist) om naar systemd-services en -timers voor de vakantieserver.

Gebruik (op de Mac, door vakantie.sh):
    python3 launchd_naar_systemd.py --in ~/Library/LaunchAgents --out /tmp/weerlab-units

Wat het doet:
  - leest elke plist met een Label dat begint met nl.edaldus. of nl.weerlab.
  - StartInterval        -> timer met OnUnitActiveSec
  - StartCalendarInterval -> timer met OnCalendar (lokale tijd, server staat op Europe/Amsterdam)
  - KeepAlive            -> service die steeds opnieuw start (Restart=always)
  - RunAtLoad            -> timer start de taak ook direct na het aanzetten
  - Mac-paden naar Python worden vervangen door /usr/local/bin/python3 (de venv op de server)
  - taken die alleen op de Mac zin hebben worden overgeslagen (zie SKIP)

Alle timers hangen aan weerlab.target: `systemctl start weerlab.target` zet alles aan,
`systemctl stop weerlab.target` alles uit.
"""
from __future__ import annotations

import argparse
import plistlib
import sys
from pathlib import Path

PREFIXES = ("nl.edaldus.", "nl.weerlab.")

# Taken die op de server geen zin hebben of de Mac zelf beheren.
SKIP = {
    "nl.edaldus.macbook-check": "controleert de MacBook via SSH; niet relevant op de server",
    "nl.edaldus.weerkaarten.pull": "pull-job van de MacBook-reserve",
    "nl.edaldus.backup": "Mac-back-up; de server is zelf al een kopie",
    "nl.edaldus.meteobewaking-gladheid-besluit": "eenmaal per jaar op 10 november; handmatig",
}

PYTHON_MAC = (
    "/Library/Frameworks/Python.framework/Versions/3.13/bin/python3",
    "/opt/homebrew/bin/python3",
    "/usr/bin/python3",
)
PYTHON_SERVER = "/usr/local/bin/python3"
DEFAULT_PATH = "/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
USER = "aldus"
HOME = "/Users/aldus"  # symlink naar /home/aldus op de server

WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


def fix_python(s: str) -> str:
    for p in PYTHON_MAC:
        s = s.replace(p, PYTHON_SERVER)
    return s


def systemd_quote(arg: str) -> str:
    """Eén argument veilig voor ExecStart= (systemd-quoting, geen shell)."""
    arg = arg.replace("\\", "\\\\").replace('"', '\\"')
    arg = arg.replace("%", "%%").replace("$", "$$")
    return f'"{arg}"'


def env_quote(key: str, value: str) -> str:
    value = value.replace("\\", "\\\\").replace('"', '\\"').replace("%", "%%")
    return f'"{key}={value}"'


def calendar_spec(entry: dict) -> str:
    """launchd StartCalendarInterval-dict -> systemd OnCalendar.

    Ontbrekende sleutels betekenen in launchd 'elke'; dat is in systemd '*'.
    """
    unknown = set(entry) - {"Minute", "Hour", "Day", "Weekday", "Month"}
    if unknown:
        raise ValueError(f"onbekende kalendersleutels: {sorted(unknown)}")
    dow = ""
    if "Weekday" in entry:
        dow = WEEKDAYS[int(entry["Weekday"])] + " "
    month = f"{int(entry['Month']):02d}" if "Month" in entry else "*"
    day = f"{int(entry['Day']):02d}" if "Day" in entry else "*"
    hour = f"{int(entry['Hour']):02d}" if "Hour" in entry else "*"
    minute = f"{int(entry['Minute']):02d}" if "Minute" in entry else "*"
    return f"{dow}*-{month}-{day} {hour}:{minute}:00"


def unit_name(label: str) -> str:
    return "weerlab-" + label.split(".", 2)[2].replace(".", "-")


def convert(d: dict) -> dict[str, str]:
    label = d["Label"]
    name = unit_name(label)
    args = d.get("ProgramArguments") or [d["Program"]]
    args = [fix_python(str(a)) for a in args]

    env = {"PATH": DEFAULT_PATH, "HOME": HOME, "USER": USER, "LANG": "nl_NL.UTF-8", "LC_ALL": "nl_NL.UTF-8"}
    for k, v in (d.get("EnvironmentVariables") or {}).items():
        env[k] = str(v)
    # Mac-PATH's beginnen soms met /opt/homebrew/bin; op de server staat alles in /usr/local/bin.
    if "PATH" in (d.get("EnvironmentVariables") or {}):
        parts = env["PATH"].split(":")
        if "/usr/local/bin" in parts:
            parts.remove("/usr/local/bin")
        env["PATH"] = ":".join(["/usr/local/bin", *parts])

    keepalive = bool(d.get("KeepAlive"))
    svc = [
        "[Unit]",
        f"Description=Weerlab-taak {label}",
        "After=network-online.target",
        "Wants=network-online.target",
        "OnFailure=wl-faal@%n.service",
    ]
    if keepalive:
        svc.append("PartOf=weerlab.target")
    svc += [
        "",
        "[Service]",
        "Type=simple" if keepalive else "Type=oneshot",
        f"User={USER}",
        f"WorkingDirectory={d.get('WorkingDirectory', HOME)}",
        "Environment=" + " ".join(env_quote(k, v) for k, v in env.items()),
        "EnvironmentFile=-/etc/weerlab/secrets.env",
        "ExecStart=" + " ".join(systemd_quote(a) for a in args),
    ]
    if keepalive:
        svc += ["Restart=always", f"RestartSec={int(d.get('ThrottleInterval', 10))}"]
    else:
        # Een taak die blijft hangen mag de volgende ronde niet eeuwig blokkeren.
        svc.append("TimeoutStartSec=3h")
    if "Nice" in d:
        svc.append(f"Nice={int(d['Nice'])}")
    if d.get("LowPriorityIO"):
        svc.append("IOSchedulingClass=idle")
    nofile = (d.get("SoftResourceLimits") or {}).get("NumberOfFiles")
    if nofile:
        svc.append(f"LimitNOFILE={int(nofile)}")
    out = d.get("StandardOutPath")
    err = d.get("StandardErrorPath")
    if out:
        svc.append(f"StandardOutput=append:{out}")
    if err:
        svc.append(f"StandardError=append:{err}")
    svc.append("")
    if keepalive:
        svc += ["[Install]", "WantedBy=weerlab.target", ""]

    units = {f"{name}.service": "\n".join(svc)}
    if keepalive:
        return units

    tim = ["[Unit]", f"Description=Planning voor {label}", "PartOf=weerlab.target", "", "[Timer]"]
    interval = d.get("StartInterval")
    cal = d.get("StartCalendarInterval")
    if interval:
        first = "30s" if d.get("RunAtLoad") else f"{int(interval)}s"
        tim += [f"OnActiveSec={first}", f"OnUnitActiveSec={int(interval)}s"]
    elif cal is not None:
        entries = cal if isinstance(cal, list) else [cal]
        tim += [f"OnCalendar={calendar_spec(e)}" for e in entries]
        if d.get("RunAtLoad"):
            tim.append("OnActiveSec=30s")
    elif d.get("RunAtLoad"):
        tim.append("OnActiveSec=30s")
    else:
        raise ValueError("geen planning (StartInterval, StartCalendarInterval, KeepAlive of RunAtLoad)")
    tim += ["AccuracySec=1s", "", "[Install]", "WantedBy=weerlab.target", ""]
    units[f"{name}.timer"] = "\n".join(tim)
    return units


TARGET = """[Unit]
Description=Alle Weerlab-taken (vakantieserver)
"""


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--in", dest="src", type=Path, nargs="+", required=True, help="map(pen) met plist-bestanden")
    ap.add_argument("--out", type=Path, required=True, help="map voor de systemd-bestanden")
    ap.add_argument("--skip", default="", help="extra labels om over te slaan, komma-gescheiden")
    a = ap.parse_args(argv)

    skip = dict(SKIP)
    for lab in filter(None, (s.strip() for s in a.skip.split(","))):
        skip[lab] = "op verzoek overgeslagen"

    a.out.mkdir(parents=True, exist_ok=True)
    (a.out / "weerlab.target").write_text(TARGET)
    done, skipped, failed = [], [], []
    seen = set()
    for src in a.src:
        for p in sorted(src.glob("*.plist")):
            try:
                d = plistlib.load(p.open("rb"))
            except Exception as e:  # noqa: BLE001
                failed.append((p.name, f"onleesbaar: {e}"))
                continue
            label = d.get("Label", "")
            if not label.startswith(PREFIXES) or label in seen:
                continue
            seen.add(label)
            if d.get("Disabled"):
                skipped.append((label, "staat op de Mac uit (Disabled)"))
                continue
            if label in skip:
                skipped.append((label, skip[label]))
                continue
            try:
                units = convert(d)
            except Exception as e:  # noqa: BLE001
                failed.append((label, str(e)))
                continue
            for fn, text in units.items():
                (a.out / fn).write_text(text)
            done.append(label)

    print(f"Omgezet: {len(done)} taken")
    for lab, why in skipped:
        print(f"Overgeslagen: {lab} ({why})")
    for lab, why in failed:
        print(f"MISLUKT: {lab}: {why}", file=sys.stderr)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
