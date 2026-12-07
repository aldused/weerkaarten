#!/usr/bin/env python3
"""Kansen op temperatuur, neerslag, zon en wind per ECMWF-gridcel boven Nederland.

Per ensemblelid (50 × enfo/pf + oper/fc, sinds cycle 50r1 tevens het controlelid)
en per dag (00-24 UT, KNMI-definitie):

  tx/tn  echte dagmaximum/-minimum uit mx2t3/mn2t3 (t/m +144 u) en mx2t6/mn2t6
  rr     neerslagsom uit tp; rr6 = 00-06/06-12/12-18/18-24 UT
  zo     zonuren uit ssrd via zon.py (geijkt op KNMI-uurmetingen Q + SQ);
         zm = zonminuten per modelvenster zw (UT-uur binnen de dag), zmax = astronomisch mogelijk
  fx     hoogste 10m-windsnelheid (m/s) van de momentane 10u/10v op de modelstappen binnen de dag
         (3-uurlijks t/m +144 u, daarna 6-uurlijks); fg = daggemiddelde daarvan; fd = richting (°)
         van de gemiddelde windvector; fx4 = hoogste wind per dagdeel 00-06/06-12/12-18/18-24 UT
  gx     hoogste windstoot (km/u) uit 10fg/10fg3. Let op: t/m +90 u geeft 10fg alleen het
         maximum van het laatste uur van elk 3-uursblok (8 van de 24 uur), daarna 3- en 6-uurmax.
         Die 1-uursstoten worden met GU1H vermenigvuldigd (zie daar), zodat de dagmax aansluit.

Alleen de benodigde GRIB-berichten worden opgehaald (open-data-index + enkelvoudige
HTTP Range-requests, geen multipart). Bemonsterd op elke 0,25°-gridcel waar minstens
één plaats uit ../temperature-places.json (GeoNames NL) in ligt. Een dag of venster
zonder volledige dekking ontbreekt (nooit half).

Uitvoer (naast de webpagina kansenpluim.html):
    data/<JJJJMMDDUU>/index.json + data/<run>/cel/<lat>_<lon>.json   (onveranderlijk per run)
    data/current.json                                                (wijst naar de nieuwste run)

    python3 fetch.py                      # nieuwste complete 00/12-run (+360 u)
    python3 fetch.py --date 20261206 --time 12
    python3 fetch.py --check              # print de nieuwste complete run, haalt niets op
"""

from __future__ import annotations

import argparse
import concurrent.futures as cf
import json
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

import eccodes
import numpy as np

import zon

HERE = Path(__file__).resolve().parent
REPO = HERE.parent
PLACES = REPO / "temperature-places.json"
SOURCES = {"google": "https://storage.googleapis.com/ecmwf-open-data",
           "ecmwf": "https://data.ecmwf.int/forecasts",
           "aws": "https://ecmwf-forecasts.s3.eu-central-1.amazonaws.com"}
ROOT = SOURCES["google"]
UA = {"User-Agent": "weerlab-kansen/1.0"}
STEPS3 = list(range(3, 145, 3))
STEPS6 = list(range(150, 361, 6))
MEMBERS = list(range(51))  # 0 = oper/HRES
SCHEMA = 4
# Dagmax-stoot uit 8 van de 24 uur (10fg t/m +90 u) mist een deel van de pieken. KNMI-uurwaarden FX
# (38 stations, 2021-2026, 85 495 stationsdagen): max(HH=3,6..24) × 1,05 geeft dezelfde overschrijdings-
# frequentie als de echte dagmax bij 60/75/90/100 km/u (11,7/3,4/0,8/0,25% vs 11,3/3,4/0,9/0,29%).
GU1H = 1.05
FOLDER = lambda run: f"{run:%Y%m%d%H}-v{SCHEMA}"   # nieuw schema -> nieuwe (onveranderlijke) runmap


def cells():
    """Unieke 0,25°-cellen (lat, lon) waar een NL-plaats in valt."""
    places = json.loads(PLACES.read_text())["places"]
    return sorted({(round(p["lat"] * 4) / 4, round(p["lon"] * 4) / 4) for p in places})


def cell_name(lat, lon):
    return f"{lat:.2f}_{lon:.2f}"


def get(url, rng=None, tries=4):
    for k in range(tries):
        try:
            h = dict(UA)
            if rng:
                h["Range"] = f"bytes={rng[0]}-{rng[1] - 1}"
            with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=90) as r:
                data = r.read()
            if rng and len(data) != rng[1] - rng[0]:
                raise IOError(f"kort antwoord {len(data)} != {rng[1] - rng[0]}")
            return data
        except Exception:
            if k == tries - 1:
                raise
            time.sleep(2 + 3 * k)


def base(run, stream, typ, step):
    ymd, hh = run.strftime("%Y%m%d"), run.strftime("%H")
    return f"{ROOT}/{ymd}/{hh}z/ifs/0p25/{stream}/{ymd}{hh}0000-{step}h-{stream}-{typ}"


def latest_run():
    now = datetime.now(timezone.utc)
    t = now.replace(minute=0, second=0, microsecond=0, hour=12 if now.hour >= 12 else 0)
    for _ in range(6):
        try:
            get(base(t, "enfo", "ef", 360) + ".index", tries=1)
            get(base(t, "oper", "fc", 360) + ".index", tries=1)
            return t
        except Exception:
            t -= timedelta(hours=12)
    raise SystemExit("geen complete 00/12-run gevonden")


def wanted(step):
    w = ({"mx2t3", "mn2t3"} if step <= 144 else {"mx2t6", "mn2t6"}) | {"ssrd"}
    if step % 6 == 0:
        w.add("tp")
    w |= {"10u", "10v", "10fg3" if 90 < step <= 144 else "10fg"}
    return w


def jobs_for_step(run, step):
    """(url, (start,end)) per aaneengesloten bytebereik."""
    out = []
    for stream, typ in (("enfo", "ef"), ("oper", "fc")):
        b = base(run, stream, typ, step)
        idx = [json.loads(l) for l in get(b + ".index").decode().splitlines() if l.strip()]
        sel = sorted((e["_offset"], e["_offset"] + e["_length"]) for e in idx
                     if e.get("param") in wanted(step) and e.get("type") in ("pf", "fc"))
        merged = []
        for a, z in sel:
            if merged and a == merged[-1][1]:
                merged[-1][1] = z
            else:
                merged.append([a, z])
        out += [(b + ".grib2", tuple(r)) for r in merged]
    return out


GRID = {}


def split_grib(blob):
    i = 0
    while i < len(blob):
        j = blob.find(b"GRIB", i)
        if j < 0:
            break
        n = int.from_bytes(blob[j + 8:j + 16], "big")  # GRIB2 totale lengte
        yield blob[j:j + n]
        i = j + n


def decode(blob, pts):
    res = []
    for msg in split_grib(blob):
        gid = eccodes.codes_new_from_message(msg)
        try:
            if "idx" not in GRID:
                near = eccodes.codes_grib_find_nearest_multiple(gid, False, [p[0] for p in pts], [p[1] for p in pts])
                GRID["idx"] = np.array([int(x["index"]) for x in near])
                GRID["pts"] = [(float(x["lat"]), float(x["lon"])) for x in near]
            short = eccodes.codes_get(gid, "shortName")
            num = 0 if eccodes.codes_get(gid, "dataType") == "fc" else int(eccodes.codes_get(gid, "number"))
            end = int(eccodes.codes_get(gid, "endStep"))
            vals = eccodes.codes_get_values(gid)[GRID["idx"]]
            if short == "ssrd":
                res.append(("ss", num, end, vals / 1e4))        # J/m2 -> J/cm2, sinds run
            elif short == "tp":
                res.append(("tp", num, end, vals * 1000.0))     # m -> mm, sinds run
            elif short in ("10u", "10v"):
                res.append((short[-1], num, end, vals))          # 'u'/'v' m/s, momentaan
            elif short.startswith("10fg"):
                res.append(("gu", num, end, vals * 3.6))         # max windstoot km/u over voorgaande periode
            else:
                res.append((short[:2], num, end, vals - 273.15))
        finally:
            eccodes.codes_release(gid)
    return res


def r1(a):
    """numpy-matrix -> geneste lijsten met 1 decimaal, NaN -> None."""
    a = np.asarray(a, dtype=float)
    if a.ndim == 1:
        return [None if np.isnan(v) else round(float(v), 1) for v in a]
    return [r1(x) for x in a]


def ri(a):
    """numpy-matrix (2D) -> gehele getallen, NaN -> None."""
    return [[None if np.isnan(v) else int(round(float(v))) for v in row] for row in np.asarray(a, dtype=float)]


def build_cell(ci, lat, lon, run, days, windows, win, sun):
    t = lambda h: (run + timedelta(hours=h)).timestamp()
    nm, nd = len(MEMBERS), len(days)
    field = lambda kind, h: None if (f := win.get((kind[0], kind[1], h))) is None else f[ci]

    def stack(kind, h):
        """Waarden van alle leden op stap h (None als er één ontbreekt)."""
        if h == 0 and kind in ("tp", "ss"):
            return np.zeros(nm)
        v = [field((kind, m), h) for m in MEMBERS]
        return None if any(x is None for x in v) else np.array(v, dtype=float)

    tx = np.full((nm, nd), np.nan); tn = np.full_like(tx, np.nan)
    rr = np.full_like(tx, np.nan); rr6 = np.full((nm, nd, 4), np.nan)
    zo = np.full_like(tx, np.nan)
    fx = np.full_like(tx, np.nan); fg = np.full_like(tx, np.nan); fd = np.full_like(tx, np.nan)
    gx = np.full_like(tx, np.nan); fx4 = np.full((nm, nd, 4), np.nan)
    zm, zw, zmax = [], [], []
    for di, (_, h0) in enumerate(days):
        ws = [w for w in windows if w[0] >= h0 and w[1] <= h0 + 24]
        # temperatuur
        if sum(w[1] - w[0] for w in ws) == 24:
            xs = [stack("mx", w[1]) for w in ws]; ns = [stack("mn", w[1]) for w in ws]
            if all(x is not None for x in xs + ns):
                tx[:, di] = np.max(xs, axis=0); tn[:, di] = np.min(ns, axis=0)
        # wind: momentane 10u/10v op de stappen (h0, h0+24]; volledige dag vereist
        hs = [w[1] for w in ws]
        if sum(w[1] - w[0] for w in ws) == 24:
            us = [stack("u", h) for h in hs]; vs = [stack("v", h) for h in hs]
            gs = [None if (g := stack("gu", h)) is None else g * (GU1H if h <= 90 else 1.0) for h in hs]
            if all(x is not None for x in us + vs):
                U, V = np.array(us).T, np.array(vs).T                          # (leden, stappen)
                S = np.hypot(U, V)
                fx[:, di] = S.max(axis=1); fg[:, di] = S.mean(axis=1)
                fd[:, di] = (np.degrees(np.arctan2(-U.mean(axis=1), -V.mean(axis=1))) + 360) % 360
                for b in range(4):
                    sel = [k for k, h in enumerate(hs) if h0 + 6 * b < h <= h0 + 6 * (b + 1)]
                    if sel:
                        fx4[:, di, b] = S[:, sel].max(axis=1)
            if all(x is not None for x in gs):
                gx[:, di] = np.max(gs, axis=0)
        # neerslag (6-uursblokken)
        acc = [stack("tp", h0 + 6 * b) for b in range(5)]
        if all(a is not None for a in acc):
            parts = np.clip(np.diff(np.array(acc), axis=0).T, 0, None)        # (leden, 4)
            rr6[:, di, :] = parts; rr[:, di] = parts.sum(axis=1)
        # zon per modelvenster
        geo = [(w, zon.window_geometry(lat, lon, t(w[0]), t(w[1]))) for w in ws]
        geo = [(w, g) for w, g in geo if g[1] > 0]
        zw.append([[w[0] - h0, w[1] - h0] for w, _ in geo])
        zmax.append(round(sum(g[1] for _, g in geo) / 60, 2))
        mins = []
        for w, (qcs, dmin, emax) in geo:
            a0, a1 = stack("ss", w[0]), stack("ss", w[1])
            if a0 is None or a1 is None or qcs <= 0.5:
                mins.append(None if a0 is None or a1 is None else np.zeros(nm)); continue
            kcs = np.clip(a1 - a0, 0, None) / qcs
            f = np.array([sun.fraction(k, emax, w[1] - w[0]) for k in kcs])
            mins.append(np.clip(f, 0, 1) * dmin)
        if mins and all(m is not None for m in mins):
            M = np.array(mins).T                                                # (leden, vensters)
            zo[:, di] = M.sum(axis=1) / 60
            zm.append(np.round(M).astype(int).tolist())
        else:
            zm.append(None)
    # zm per lid: [lid][dag][venster]
    zm_member = [[(zm[di][m] if zm[di] is not None else None) for di in range(nd)] for m in range(nm)]
    return {
        "lat": lat, "lon": lon,
        "tx": r1(tx), "tn": r1(tn), "rr": r1(rr),
        "rr6": [[None if np.isnan(rr6[m, d, 0]) else r1(rr6[m, d]) for d in range(nd)] for m in range(nm)],
        "zo": r1(zo), "zm": zm_member, "zw": zw, "zmax": zmax,
        "fx": r1(fx), "fg": r1(fg), "fd": ri(fd),
        "fx4": [[None if np.isnan(fx4[m, d]).all() else r1(fx4[m, d]) for d in range(nd)] for m in range(nm)],
        "gx": ri(gx),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--date")
    ap.add_argument("--time", type=int)
    ap.add_argument("--workers", type=int, default=24)
    ap.add_argument("--source", choices=sorted(SOURCES), default="google")
    ap.add_argument("--out", default=str(HERE / "data"))
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    global ROOT
    ROOT = SOURCES[a.source]
    sun = zon.SunModel()
    run = (datetime.strptime(a.date, "%Y%m%d").replace(hour=a.time, tzinfo=timezone.utc)
           if a.date else latest_run())
    if a.check:
        print(FOLDER(run))
        return
    pts = cells()
    print("run", run.isoformat(), "cellen", len(pts), "bron", a.source, flush=True)

    t0 = time.time()
    with cf.ThreadPoolExecutor(16) as ex:
        jobs = [j for js in ex.map(lambda s: jobs_for_step(run, s), STEPS3 + STEPS6) for j in js]
    print(f"{len(jobs)} range-requests, {sum(r[1] - r[0] for _, r in jobs) / 1e9:.2f} GB", flush=True)
    decode(get(*jobs[0]), pts)  # gridindex vastleggen
    for (la, lo), (gla, glo) in zip(pts, GRID["pts"]):
        assert abs(la - gla) < 1e-3 and abs(lo - glo) < 1e-3, (la, lo, gla, glo)

    win, done = {}, 0
    with cf.ThreadPoolExecutor(a.workers) as ex:
        futs = [ex.submit(lambda j: decode(get(*j), pts), j) for j in jobs]
        for f in cf.as_completed(futs):
            for kind, num, end, vals in f.result():
                win[(kind, num, end)] = vals
            done += 1
            if done % 500 == 0:
                print(f"  {done}/{len(jobs)}  {time.time() - t0:.0f}s", flush=True)
    print(f"download+decode {time.time() - t0:.0f}s, {len(win)} velden", flush=True)

    windows = [(s - 3, s) for s in STEPS3] + [(s - 6, s) for s in STEPS6]
    d = (run + timedelta(days=1)).replace(hour=0) if run.hour else run
    days = []
    while (h0 := int((d - run).total_seconds() // 3600)) + 24 <= 360:
        days.append((d, h0)); d += timedelta(days=1)

    folder = FOLDER(run)
    root = Path(a.out); out = root / folder; (out / "cel").mkdir(parents=True, exist_ok=True)
    for ci, (lat, lon) in enumerate(pts):
        doc = build_cell(ci, lat, lon, run, days, windows, win, sun)
        p = out / "cel" / f"{cell_name(lat, lon)}.json"
        tmp = p.with_suffix(".tmp"); tmp.write_text(json.dumps(doc, separators=(",", ":"), allow_nan=False)); tmp.replace(p)
    index = {
        "schema": SCHEMA,
        "run": run.strftime("%Y-%m-%dT%H:%MZ"),
        "made": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),
        "source": "ECMWF Open Data IFS 0,25° · enfo/pf 1-50 + oper/fc",
        "days": [dd.strftime("%Y-%m-%d") for dd, _ in days],
        "cells": [cell_name(la, lo) for la, lo in pts],
        "zon_kalibratie": json.loads(zon.CAL_PATH.read_text())["made"],
    }
    validate(out, index)
    tmp = out / "index.tmp"; tmp.write_text(json.dumps(index, separators=(",", ":"))); tmp.replace(out / "index.json")
    cur = {"run": index["run"], "folder": folder, "made": index["made"]}
    tmp = root / "current.tmp"; tmp.write_text(json.dumps(cur, separators=(",", ":"))); tmp.replace(root / "current.json")
    print(f"geschreven {len(pts)} cellen + index.json in {time.time() - t0:.0f}s -> {out}", flush=True)


def validate(out, index):
    """Weiger een onvolledige set: elke cel moet voor alle dagen tx/tn/rr/zo van ≥ 45 leden hebben."""
    if len(index["days"]) < 14:
        raise SystemExit(f"te weinig dagen: {len(index['days'])}")
    for name in index["cells"]:
        c = json.loads((out / "cel" / f"{name}.json").read_text())
        for key in ("tx", "tn", "rr", "zo", "fx", "gx"):
            for d in range(len(index["days"])):
                n = sum(1 for row in c[key] if row[d] is not None)
                if n < 45:
                    raise SystemExit(f"cel {name} {key} dag {d}: maar {n} leden")


if __name__ == "__main__":
    main()
