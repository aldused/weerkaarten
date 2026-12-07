#!/usr/bin/env python3
"""Zonneschijnduur uit globale straling (ECMWF ssrd), geijkt op KNMI-uurmetingen.

ECMWF Open Data levert per ensemblelid alleen globale straling (ssrd), geen directe
straling of zonneschijnduur. Daarom per venster (3 u t/m +144, daarna 6 u, net als
het model):

    kcs = Q_venster / Q_heldere_hemel_venster          (Haurwitz, 5-min integratie)
    zonfractie = g(kcs, zonshoogteklasse)               (tabel uit KNMI Q + SQ)
    zonminuten = zonfractie * minuten met zon boven de horizon

De tabel g komt uit gemeten KNMI-uurwaarden (Q én SQ op dezelfde AWS), dus geen
modelreferentie en geen Open-Meteo. Modelbias in ssrd wordt niet gecorrigeerd.

    python3 zon.py --fit        # bouw zon_kalibratie.json uit wgt/cache/knmi_uur
"""

from __future__ import annotations

import argparse
import io
import json
import zipfile
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
KNMI_DIR = HERE.parent.parent / "wgt" / "cache" / "knmi_uur"
CAL_PATH = HERE / "zon_kalibratie.json"
# Spreiding over NL: kust, binnenland, noord, zuid.
FIT_STATIONS = {260: (52.100, 5.180), 344: (51.962, 4.447), 380: (50.906, 5.762), 280: (53.125, 6.585),
                310: (51.442, 3.596), 240: (52.318, 4.790), 370: (51.451, 5.377), 290: (52.274, 6.891),
                235: (52.928, 4.781), 270: (53.224, 5.752)}
K_EDGES = np.round(np.arange(0.0, 1.3001, 0.05), 3)          # kcs-klassen
E_EDGES = np.array([-90, 6, 12, 20, 30, 45, 90.0])            # max zonshoogte in venster (graden)
SUB = 12                                                      # 5-min substappen per uur


def sun_elev(lat, lon, t_epoch_s):
    """Zonshoogte (graden), NOAA-benadering. t in UTC-seconden (array)."""
    t = np.asarray(t_epoch_s, dtype=float)
    jd = t / 86400.0 + 2440587.5
    n = jd - 2451545.0
    L = np.radians((280.460 + 0.9856474 * n) % 360)
    g = np.radians((357.528 + 0.9856003 * n) % 360)
    lam = L + np.radians(1.915) * np.sin(g) + np.radians(0.020) * np.sin(2 * g)
    eps = np.radians(23.439 - 0.0000004 * n)
    dec = np.arcsin(np.sin(eps) * np.sin(lam))
    ra = np.arctan2(np.cos(eps) * np.sin(lam), np.cos(lam))
    gmst = (18.697374558 + 24.06570982441908 * n) % 24
    ha = np.radians(gmst * 15 + lon) - ra
    la = np.radians(lat)
    return np.degrees(np.arcsin(np.sin(la) * np.sin(dec) + np.cos(la) * np.cos(dec) * np.cos(ha)))


def hour_geometry(lat, lon, hour_end_epoch_s):
    """Per uur (eindtijd): heldere-hemel Q (J/cm2), minuten zon > 0°, max zonshoogte."""
    he = np.asarray(hour_end_epoch_s, dtype=float)
    ts = he[:, None] - 3600 + (np.arange(SUB) + 0.5) * (3600 / SUB)
    el = sun_elev(lat, lon, ts)
    cz = np.clip(np.sin(np.radians(el)), 0, None)
    ghi = np.where(cz > 0, 1098.0 * cz * np.exp(-0.057 / np.maximum(cz, 1e-3)), 0.0)   # Haurwitz W/m2
    qcs = ghi.mean(axis=1) * 0.36                                                        # J/cm2 per uur
    dmin = (el > 0).sum(axis=1) * (60 / SUB)
    return qcs, dmin, el.max(axis=1)


def window_geometry(lat, lon, w_start_epoch_s, w_end_epoch_s):
    """Venster (start, eind] als som van uren."""
    qcs = dmin = 0.0
    emax = -90.0
    for h in range(int(w_start_epoch_s) + 3600, int(w_end_epoch_s) + 1, 3600):
        q, d, e = hour_geometry(lat, lon, np.array([h]))
        qcs += q[0]; dmin += d[0]; emax = max(emax, e[0])
    return qcs, dmin, emax


class SunModel:
    def __init__(self, path=CAL_PATH):
        c = json.loads(Path(path).read_text())
        self.k = np.array(c["k_mid"]); self.e = np.array(c["e_edges"])
        self.tab = {int(w): np.array(v) for w, v in c["table"].items()}

    def fraction(self, kcs, emax, wlen_h):
        tab = self.tab[3 if wlen_h <= 3 else 6]
        ei = int(np.clip(np.searchsorted(self.e, emax, side="right") - 1, 0, tab.shape[0] - 1))
        return float(np.interp(kcs, self.k, tab[ei]))

    def minutes(self, lat, lon, w0, w1, q_jcm2):
        qcs, dmin, emax = window_geometry(lat, lon, w0, w1)
        if dmin <= 0 or qcs <= 0.5:
            return 0.0
        f = self.fraction(max(0.0, q_jcm2) / qcs, emax, (w1 - w0) / 3600)
        return float(np.clip(f, 0, 1) * dmin)


def read_hourly(stn):
    raw = zipfile.ZipFile(KNMI_DIR / f"uurgeg_{stn}.zip").read(zipfile.ZipFile(KNMI_DIR / f"uurgeg_{stn}.zip").namelist()[0]).decode("latin-1")
    rows = []
    for line in raw.splitlines():
        if not line or line.startswith("#") or not line.strip()[0].isdigit():
            continue
        p = [x.strip() for x in line.split(",")]
        if len(p) < 12 or not p[10] or not p[11]:
            continue
        sq = int(p[10]); sq = 0.25 if sq == -1 else sq          # -1 = < 0,05 u
        rows.append((p[1], int(p[2]), sq * 6.0, float(p[11])))     # minuten, J/cm2
    return rows


def fit():
    acc = {3: {}, 6: {}}
    for stn, (lat, lon) in FIT_STATIONS.items():
        if not (KNMI_DIR / f"uurgeg_{stn}.zip").exists():
            print("ontbreekt", stn); continue
        rows = read_hourly(stn)
        ends = np.array([datetime.strptime(d, "%Y%m%d").replace(tzinfo=timezone.utc).timestamp() + hh * 3600 for d, hh, _, _ in rows])
        sq = np.array([r[2] for r in rows]); q = np.array([r[3] for r in rows])
        qcs, dmin, emax = hour_geometry(lat, lon, ends)
        idx = {int(e): i for i, e in enumerate(ends)}
        for wl in (3, 6):
            for i, e in enumerate(ends):
                if int(e) % (wl * 3600):
                    continue
                ii = [idx.get(int(e) - 3600 * k) for k in range(wl)]
                if None in ii:
                    continue
                Qc = qcs[ii].sum(); D = dmin[ii].sum()
                if D < 15 or Qc < 2:
                    continue
                kc = q[ii].sum() / Qc; r = min(1.0, sq[ii].sum() / D); em = emax[ii].max()
                ki = int(np.clip(np.searchsorted(K_EDGES, kc, side="right") - 1, 0, len(K_EDGES) - 2))
                ei = int(np.clip(np.searchsorted(E_EDGES, em, side="right") - 1, 0, len(E_EDGES) - 2))
                acc[wl].setdefault((ei, ki), []).append(r)
        print("station", stn, len(rows), "uren", flush=True)
    k_mid = ((K_EDGES[:-1] + K_EDGES[1:]) / 2).tolist()
    table, counts = {}, {}
    for wl in (3, 6):
        tab = np.zeros((len(E_EDGES) - 1, len(k_mid))); cnt = np.zeros_like(tab)
        for ei in range(tab.shape[0]):
            for ki in range(tab.shape[1]):
                v = acc[wl].get((ei, ki), [])
                cnt[ei, ki] = len(v)
                tab[ei, ki] = np.mean(v) if len(v) >= 30 else np.nan
            # dunne klassen opvullen + monotoon niet-dalend in kcs
            row = tab[ei]; ok = ~np.isnan(row)
            row[:] = np.interp(np.arange(len(row)), np.where(ok)[0], row[ok]) if ok.any() else 0
            row[:] = np.maximum.accumulate(np.clip(row, 0, 1))
        table[wl] = np.round(tab, 4).tolist(); counts[wl] = cnt.astype(int).tolist()
    CAL_PATH.write_text(json.dumps({"made": datetime.now(timezone.utc).isoformat(timespec="minutes"),
        "stations": sorted(FIT_STATIONS), "k_mid": k_mid, "e_edges": E_EDGES.tolist(),
        "table": table, "counts": counts,
        "note": "zonfractie (SQ/minuten zon>0) per kcs=Q/Q_haurwitz en max zonshoogte; KNMI-uurdata"}, indent=1))
    print("geschreven", CAL_PATH)
    for wl in (3, 6):
        print(wl, "u:", *[" ".join(f"{x:.2f}" for x in r[::4]) for r in np.array(table[wl])], sep="\n  ")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--fit", action="store_true"); a = ap.parse_args()
    if a.fit:
        fit()
