#!/usr/bin/env python3
"""
knmi_l5.py — L5 gemiddelde klimaatrecords
Berekent records op basis van 5 hoofdstations (gemiddelde = Landelijk L5).

Stations:
  De Bilt       260
  Den Helder    235
  Eelde         280
  Vlissingen    310
  Maastricht    380

Parameters: TX, TN, TG (in 0.1°C → °C), RH (in 0.1mm → mm), SQ (in 0.1u → uren)
Data: etmgeg_{NR}.zip via cdn.knmi.nl

Output: l5_records.json
"""

import os
import subprocess
import json
import zipfile
import urllib.request
import numpy as np
import pandas as pd
from climate_periods import complete_days
from datetime import datetime, date, timedelta

# ── Configuratie ──────────────────────────────────────────────────────────────

L5_STATIONS = {
    235: "Den Helder",
    260: "De Bilt",
    280: "Eelde",
    310: "Vlissingen",
    380: "Maastricht",
}

PARAMS = ["TX", "TN", "TG", "RH", "SQ"]

BASE_URL   = "https://cdn.knmi.nl/knmi/map/page/klimatologie/gegevens/daggegevens/etmgeg_{nr}.zip"
SCRIPT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # projectroot
CACHE_DIR  = os.path.join(SCRIPT_DIR, "l5_cache")
OUTPUT_JSON = os.path.join(SCRIPT_DIR, "l5_records.json")

TOP_N = 25

SEIZOENEN = {
    "Winter": [12, 1, 2],
    "Lente":  [3, 4, 5],
    "Zomer":  [6, 7, 8],
    "Herfst": [9, 10, 11],
}

MAANDEN_NL = ["", "januari", "februari", "maart", "april", "mei", "juni",
               "juli", "augustus", "september", "oktober", "november", "december"]

PARAM_LABELS = {
    "TX": "Max temperatuur (TX)",
    "TN": "Min temperatuur (TN)",
    "TG": "Gem temperatuur (TG)",
    "RH": "Neerslag (RH)",
    "SQ": "Zonuren (SQ)",
}

PARAM_EENHEID = {
    "TX": "°C",
    "TN": "°C",
    "TG": "°C",
    "RH": "mm",
    "SQ": "uur",
}

# ── Download & parse ──────────────────────────────────────────────────────────

def download_station(nr: int) -> pd.DataFrame:
    """Download etmgeg_{nr}.zip en retourneer DataFrame met TX/TN/TG/RH per dag."""
    os.makedirs(CACHE_DIR, exist_ok=True)
    cache_path = os.path.join(CACHE_DIR, f"etmgeg_{nr}.zip")

    cache_geldig = False
    if os.path.exists(cache_path):
        cache_geldig = datetime.fromtimestamp(os.path.getmtime(cache_path)).date() == date.today()

    if not cache_geldig:
        url = BASE_URL.format(nr=nr)
        print(f"  Downloaden: [{nr}] {L5_STATIONS[nr]}")
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=30) as resp:
                data = resp.read()
            with open(cache_path, "wb") as f:
                f.write(data)
        except Exception as e:
            print(f"  FOUT: {e}")
            return pd.DataFrame()
    else:
        print(f"  Cache: [{nr}] {L5_STATIONS[nr]}")

    try:
        with zipfile.ZipFile(cache_path) as zf:
            txt_files = [n for n in zf.namelist() if n.lower().endswith(".txt")]
            if not txt_files:
                txt_files = zf.namelist()
            raw = zf.read(txt_files[0]).decode("latin-1")
    except Exception as e:
        print(f"  FOUT bij lezen ZIP: {e}")
        if os.path.exists(cache_path):
            os.remove(cache_path)
        return pd.DataFrame()

    return parse_daggegevens(raw)


def parse_daggegevens(tekst: str) -> pd.DataFrame:
    """Parse KNMI daggegevens CSV. Retourneert DataFrame met datum + TX/TN/TG/RH."""
    kolomnamen = None
    rows = []

    for regel in tekst.splitlines():
        stripped = regel.strip()
        if not stripped:
            continue
        if stripped.startswith("#"):
            if "STN" in stripped and "YYYYMMDD" in stripped:
                kolomnamen = [k.strip() for k in stripped.lstrip("#").split(",")]
            continue
        if kolomnamen is None:
            continue
        delen = [d.strip() for d in stripped.split(",")]
        if len(delen) < 4:
            continue

        def get(naam):
            try:
                idx = kolomnamen.index(naam)
                v = delen[idx].strip()
                # Alleen lege etmgeg-cellen zijn ontbrekend. Een letterlijke 9
                # betekent voor TX/TN/TG/RH/SQ de geldige meetwaarde 0,9.
                if v == "":
                    return None
                f = float(v)
                if naam in ("RH", "SQ"):
                    return 0.0 if f < 0 else f / 10.0
                return f / 10.0  # TX/TN/TG: 0.1°C → °C
            except (ValueError, IndexError):
                return None

        try:
            datum = datetime.strptime(delen[1].strip(), "%Y%m%d").date()
        except (ValueError, IndexError):
            continue

        row = {"datum": datum}
        for p in PARAMS:
            row[p] = get(p)
        rows.append(row)

    if not rows:
        return pd.DataFrame()

    df = pd.DataFrame(rows)
    df["datum"] = pd.to_datetime(df["datum"])
    return df.set_index("datum").sort_index()


def laad_alle_stations() -> dict:
    """Laad alle L5 stations. Retourneert dict {param: DataFrame met kolom per station}."""
    print("L5 stations laden...")
    station_dfs = {}
    for nr in sorted(L5_STATIONS.keys()):
        df = download_station(nr)
        if not df.empty:
            station_dfs[nr] = df

    if not station_dfs:
        raise RuntimeError("Geen stations geladen!")

    # Combineer per parameter
    result = {}
    for param in PARAMS:
        frames = {}
        for nr, df in station_dfs.items():
            if param in df.columns:
                frames[nr] = df[param].rename(nr)
        if frames:
            combined = pd.DataFrame(frames).sort_index()
            result[param] = combined
            print(f"  {param}: {len(combined)} dagen, {combined.index[0].year}–{combined.index[-1].year}")

    return result


# ── L5 gemiddelde ─────────────────────────────────────────────────────────────

def bereken_l5(combined: pd.DataFrame, min_stations: int = 3) -> pd.Series:
    """Gemiddelde van beschikbare stations per dag (min. min_stations geldig)."""
    count = combined.notna().sum(axis=1)
    gemiddeld = combined.mean(axis=1)
    return gemiddeld[count >= min_stations].round(1)


# ── Hulpfuncties ──────────────────────────────────────────────────────────────

def decade_label(maand: int, dag: int) -> str:
    suffix = "I" if dag <= 10 else ("II" if dag <= 20 else "III")
    return f"{MAANDEN_NL[maand][:3]} {suffix}"

def seizoen_van(maand: int) -> str:
    for naam, maanden in SEIZOENEN.items():
        if maand in maanden:
            return naam
    return "?"

def seizoen_jaar(ts: pd.Timestamp) -> str:
    s = seizoen_van(ts.month)
    y = ts.year + 1 if (s == "Winter" and ts.month == 12) else ts.year
    return f"{s} {y}"

def top_n(series: pd.Series, n: int = TOP_N, ascending: bool = False) -> list:
    s = series.dropna().sort_values(ascending=ascending)
    return [{"label": str(lbl), "waarde": round(float(v), 1)} for lbl, v in s.head(n).items()]


def tussenstanden(dag: pd.Series, is_som: bool, vandaag: pd.Timestamp) -> dict:
    """Stand vanaf de eerste periodedag tot en met de laatste beschikbare L5-dag."""
    maand = vandaag.to_period("M")
    seizoen = vandaag.to_period("Q-NOV")
    startdag = 1 if vandaag.day <= 10 else 11 if vandaag.day <= 20 else 21
    einddag = {1: 10, 11: 20, 21: vandaag.days_in_month}[startdag]
    perioden = {
        "decade": (vandaag.replace(day=startdag), vandaag.replace(day=einddag),
                   f"{decade_label(vandaag.month, vandaag.day)} {vandaag.year}"),
        "maand": (maand.start_time, maand.end_time.normalize(), f"{MAANDEN_NL[vandaag.month]} {vandaag.year}"),
        "seizoen": (seizoen.start_time, seizoen.end_time.normalize(), seizoen_jaar(vandaag)),
        "jaar": (vandaag.replace(month=1, day=1), vandaag.replace(month=12, day=31), str(vandaag.year)),
    }
    standen = {}
    for periode, (start, einde, label) in perioden.items():
        dagen = dag.loc[start:vandaag].dropna()
        if dagen.empty:
            continue
        tm = dagen.index[-1]
        if tm == einde or len(dagen) != (tm - start).days + 1:
            continue
        waarde = dagen.sum() if is_som else dagen.mean()
        standen[periode] = {"label": label, "waarde": float(np.round(waarde, 1)), "tm": tm.date().isoformat()}
    return standen


# ── Records per parameter ─────────────────────────────────────────────────────

def bereken_records(dag: pd.Series, param: str) -> dict:
    """Berekent alle records voor één parameter-reeks."""
    is_temp = param in ("TX", "TN", "TG")
    is_neerslag = param == "RH"
    is_zon = param == "SQ"
    is_som = is_neerslag or is_zon  # som-aggregatie voor decade/maand/seizoen/jaar

    records = {}

    # Dag records
    s = dag.copy()
    s.index = s.index.strftime("%d %b %Y")
    records["hoogste_dag"] = top_n(s, TOP_N, ascending=False)
    if is_temp:
        records["laagste_dag"] = top_n(s, TOP_N, ascending=True)

    # Decade (gemiddelde per decade voor temp, som voor neerslag/zon)
    dec_days = complete_days(dag, "decade")
    labels = dec_days.index.to_series().apply(lambda d: f"{decade_label(d.month, d.day)} {d.year}")
    if is_som:
        deca = dec_days.groupby(labels).sum().round(1)
    else:
        deca = dec_days.groupby(labels).mean().round(1)
    records["hoogste_decade"] = top_n(deca, TOP_N, ascending=False)
    if is_temp or is_zon:
        records["laagste_decade"] = top_n(deca, TOP_N, ascending=True)

    # Per kalendermaand + decade (voor "maand → decade"-filter in UI)
    # Structuur: hoogste_decade_per[mnd]["all"|"1"|"2"|"3"] = top-25 lijst
    df_dec = pd.DataFrame({
        "val":  dec_days.values,
        "jaar": dec_days.index.year,
        "mnd":  dec_days.index.month,
        "dec":  [1 if d <= 10 else (2 if d <= 20 else 3) for d in dec_days.index.day],
    })
    agg = "sum" if is_som else "mean"
    grp = (df_dec.groupby(["mnd", "dec", "jaar"])["val"].agg(agg).round(1)
           .reset_index())

    def _decade_rows(sub, ascending):
        s = sub.sort_values("val", ascending=ascending).head(TOP_N)
        return [{"label": f"{decade_label(int(r.mnd), (int(r.dec)-1)*10+1)} {int(r.jaar)}",
                 "waarde": round(float(r.val), 1)} for r in s.itertuples(index=False)]

    per_mnd_dec_hoog = {}
    per_mnd_dec_laag = {}
    for m in range(1, 13):
        mdf = grp[grp["mnd"] == m]
        hoog = {"all": _decade_rows(mdf, False)}
        laag = {"all": _decade_rows(mdf, True)}
        for d in (1, 2, 3):
            ddf = mdf[mdf["dec"] == d]
            hoog[str(d)] = _decade_rows(ddf, False)
            laag[str(d)] = _decade_rows(ddf, True)
        per_mnd_dec_hoog[str(m)] = hoog
        if is_temp or is_zon:
            per_mnd_dec_laag[str(m)] = laag
    records["hoogste_decade_per"] = per_mnd_dec_hoog
    if is_temp or is_zon:
        records["laagste_decade_per"] = per_mnd_dec_laag

    # Only complete months can be compared as monthly means or totals.
    month_days = complete_days(dag, "month")
    if is_som:
        maand = month_days.groupby(month_days.index.to_period("M")).sum().round(1)
    else:
        maand = month_days.groupby(month_days.index.to_period("M")).mean().round(1)
    maand_periods = list(maand.index)
    maand.index = [f"{MAANDEN_NL[p.month]} {p.year}" for p in maand_periods]
    records["hoogste_maand"] = top_n(maand, TOP_N, ascending=False)
    records["laagste_maand"] = top_n(maand, TOP_N, ascending=True)

    # Per kalendermaand: top-25 nat + droog (voor maand-filter in UI)
    per_mnd_hoog = {}
    per_mnd_laag = {}
    for m in range(1, 13):
        mask = [p.month == m for p in maand_periods]
        sub = maand[mask]
        per_mnd_hoog[str(m)] = top_n(sub, TOP_N, ascending=False)
        per_mnd_laag[str(m)] = top_n(sub, TOP_N, ascending=True)
    records["hoogste_maand_per"] = per_mnd_hoog
    records["laagste_maand_per"] = per_mnd_laag

    # Seizoen
    season_days = complete_days(dag, "season")
    sei_labels = season_days.index.to_series().apply(seizoen_jaar)
    if is_som:
        sei = season_days.groupby(sei_labels).sum().round(1)
    else:
        sei = season_days.groupby(sei_labels).mean().round(1)
    sei_counts = season_days.groupby(sei_labels).count()
    sei = sei[sei_counts >= 70]

    for naam in SEIZOENEN:
        subset = sei[[s for s in sei.index if s.startswith(naam)]]
        records[f"hoogste_{naam.lower()}"] = top_n(subset, TOP_N, ascending=False)
        records[f"laagste_{naam.lower()}"] = top_n(subset, TOP_N, ascending=True)

    # Complete years, including leap day.
    year_days = complete_days(dag, "year")
    if is_som:
        jaar = year_days.groupby(year_days.index.year).sum().round(1)
    else:
        jaar = year_days.groupby(year_days.index.year).mean().round(1)
    jaar_counts = year_days.groupby(year_days.index.year).count()
    jaar = jaar[jaar_counts >= 300]
    jaar.index = jaar.index.astype(str)
    records["hoogste_jaar"] = top_n(jaar, TOP_N, ascending=False)
    records["laagste_jaar"] = top_n(jaar, TOP_N, ascending=True)

    # Bewaar iedere complete periode één keer. Hoog/laag en de periodefilters
    # delen dezelfde reeks. De oudere toplijsten blijven leesbaar voor bestaande pagina’s.
    records["perioden"] = {naam: serie.to_dict() for naam, serie in (
        ("decade", deca), ("maand", maand), ("seizoen", sei), ("jaar", jaar))}
    records["tussenstanden"] = tussenstanden(dag, is_som, pd.Timestamp.now("UTC").tz_localize(None).normalize())
    return records


def jaar_statistieken(param_series: dict) -> list:
    """Per jaar: TX gem, TN gem, TG gem, RH som, warme dagen, ijsdagen, zomerse dagen."""
    # Gebruik TX als referentie voor jaren
    ref = param_series.get("TX") if "TX" in param_series else param_series.get("TG")
    if ref is None:
        return []

    result = []
    for jaar, _ in ref.groupby(ref.index.year):
        row = {"jaar": int(jaar)}
        for param, s in param_series.items():
            grp = s[s.index.year == jaar]
            if len(complete_days(grp, "year")) != (366 if pd.Timestamp(int(jaar), 1, 1).is_leap_year else 365):
                continue
            if param == "RH":
                row["rh_som"] = round(float(grp.sum()), 1)
                row["neerslagdagen"] = int((grp >= 1.0).sum())
            elif param == "TX":
                row["tx_gem"] = round(float(grp.mean()), 1)
                row["warme_dagen"] = int((grp >= 20.0).sum())
                row["zomerse_dagen"] = int((grp >= 25.0).sum())
                row["tropische_dagen"] = int((grp >= 30.0).sum())
                row["ijs_dagen"] = int((grp < 0.0).sum())
            elif param == "TN":
                row["tn_gem"] = round(float(grp.mean()), 1)
                row["vorst_dagen"] = int((grp < 0.0).sum())
            elif param == "TG":
                row["tg_gem"] = round(float(grp.mean()), 1)
            elif param == "SQ":
                row["sq_som"] = round(float(grp.sum()), 1)
        if len(row) > 1:
            result.append(row)

    return sorted(result, key=lambda x: x["jaar"])


# ── Hoofdprogramma ────────────────────────────────────────────────────────────

def main():
    print("=" * 60)
    print("knmi_l5.py — L5 Landelijk klimaatgemiddelde")
    print("=" * 60)

    # 1. Data laden
    station_data = laad_alle_stations()

    # 2. L5 gemiddelde per parameter
    print("\nL5 gemiddelden berekenen...")
    param_series = {}
    for param, combined in station_data.items():
        s = bereken_l5(combined)
        param_series[param] = s
        print(f"  {param}: {len(s)} geldige dagen, {s.index[0].year}–{s.index[-1].year}")

    # 3. Records per parameter
    print("\nRecords berekenen...")
    alle_records = {}
    for param, s in param_series.items():
        print(f"  {param}...")
        alle_records[param] = bereken_records(s, param)

    # 4. Jaaroverzicht
    print("Jaaroverzicht berekenen...")
    jaaroverzicht = jaar_statistieken(param_series)

    # 5. Metadata
    meta = {
        "stations": {str(nr): naam for nr, naam in L5_STATIONS.items()},
        "params": PARAMS,
        "param_labels": PARAM_LABELS,
        "param_eenheid": PARAM_EENHEID,
        "gegenereerd": datetime.now().strftime("%Y-%m-%d %H:%M"),
    }
    for param, s in param_series.items():
        meta[f"periode_{param}_start"] = s.index[0].strftime("%Y-%m-%d")
        meta[f"periode_{param}_eind"]  = s.index[-1].strftime("%Y-%m-%d")

    # 6. Output
    output = {
        "meta": meta,
        "records": alle_records,
        "jaaroverzicht": jaaroverzicht,
    }

    with open(OUTPUT_JSON, "w", encoding="utf-8") as f:
        json.dump(output, f, ensure_ascii=False, indent=2)
    print(f"\n✓ Geschreven naar: {OUTPUT_JSON}")

    # Samenvatting
    print("\n── Top-5 warmste jaren (TX) ──")
    for r in alle_records["TX"]["hoogste_jaar"][:5]:
        print(f"  {r['label']}: {r['waarde']} °C")
    print("\n── Top-5 koudste jaren (TN) ──")
    for r in alle_records["TN"]["laagste_jaar"][:5]:
        print(f"  {r['label']}: {r['waarde']} °C")
    print("\n── Top-5 natste jaren (RH) ──")
    for r in alle_records["RH"]["hoogste_jaar"][:5]:
        print(f"  {r['label']}: {r['waarde']} mm")


if __name__ == "__main__":
    main()
    # The pages read these feeds from R2; every scheduled export must publish.
    subprocess.run(["bash", os.path.join(SCRIPT_DIR, "shell", "r2_publish.sh"), OUTPUT_JSON], check=True)
