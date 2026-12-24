"""Weerlab neerslag-MOS. Draait naast de temperatuur-MOS op het WGT-rooster.

Gebruik: python3 wgt_neerslag_mos.py [train|maak] --wgt /pad/naar/wgt
Invoer uitsluitend lokale model- en waarnemingsarchieven. Geen DWD MOSMIX.
Een uursom op tijdstip t geldt voor (t - 1 uur, t]. Alle daggrenzen zijn NL.
"""
import argparse
import base64
import json
import os
import pickle
import struct
import sys
import tempfile
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd

ZONE = "Europe/Amsterdam"
MODELS = ("harmonie_nl", "icon_d2", "ecmwf_ifs", "ecmwf_aifs", "gfs", "icon_eu")
ONE = pd.Timedelta(hours=1)
# De eerste twee etmalen, vervolgens dag 3–5 en dag 6–8.
LEADS = [24, 48, 120]
VERSION = 1


def boundaries(now, count=8):
    return pd.date_range(now.tz_convert(ZONE).normalize(), periods=count + 1, freq="D")


def endpoints(start, end):
    return pd.date_range(start.tz_convert("UTC"), end.tz_convert("UTC"), freq="h", inclusive="right")


def observations(path):
    """KNMI-uurbestand. S is het optreden van sneeuw, RH de uursom in tienden mm."""
    with zipfile.ZipFile(path) as z:
        with z.open(z.namelist()[0]) as data:
            for line in data:
                if line.startswith(b"# STN,YYYYMMDD"):
                    names = line[2:].decode("latin-1").replace(" ", "").strip().split(",")
                    break
            else:
                raise ValueError(f"KNMI-kop ontbreekt in {path}")
            df = pd.read_csv(data, names=names, comment="#", encoding="latin-1", skipinitialspace=True,
                             usecols=["YYYYMMDD", "HH", "RH", "S"], na_values=["", " "])
    stamp = pd.to_datetime(df.YYYYMMDD, format="%Y%m%d", utc=True) + pd.to_timedelta(df.HH, unit="h")
    df = df.set_index(stamp)
    if not df.index.is_unique:
        raise ValueError(f"Dubbele KNMI-uren in {path}")
    # Het KNMI codeert een spoor <0,05 mm met -1. Lege velden blijven NaN.
    return pd.DataFrame({"rain": df.RH.where(df.RH >= -1).clip(lower=0) / 10,
                         "snow": df.S.where(df.S.isin([0, 1]))}).sort_index()


def snow_features(t, td, rr):
    """Zelfde dagpredictoren voor de opgeslagen verwachtingen en de operationele modellen.

    Temperatuur en dauwpunt tijdens de neerslag zijn belangrijker dan alleen de Tmin.
    Ook droge uren en koude maar droge dagen zitten in de training. Geen harde fasegrens.
    """
    t, td, rr = [np.asarray(field, float) for field in (t, td, rr)]
    if not t.shape == td.shape == rr.shape or t.shape[-1] not in (23, 24, 25):
        raise ValueError("Ongelijke of onvolledige etmalen")
    ok = ((t > -80) & (t < 60) & (td > -100) & (td < 60) & (rr >= 0) & (rr <= 500)).all(-1)
    t, td, rr = t[ok], td[ok], rr[ok]
    total = rr.sum(-1)
    wet = rr >= .05
    peak = rr.argmax(-1)
    rows = np.arange(len(peak))
    freeze = (t + td) * .5
    def during(field):
        return np.divide((field * rr).sum(-1), total, out=field.mean(-1), where=total > 0)
    features = [t.min(-1), td.min(-1), t.max(-1), total, rr.max(-1), wet.sum(-1),
                during(t), during(td), t[rows, peak], td[rows, peak],
                np.where(wet, t, 80.).min(-1), np.where(wet, td, 80.).min(-1),
                np.where(wet, freeze, 80.).min(-1)]
    return ok, np.column_stack(features)


def recent_snow_inputs(root, model, stations):
    """Vul de vaste hindcast aan met de eigen runs. Lees elke run maar één keer.

    Gebruik per uur de recentste verwachting binnen de eerste 12 uur, net als
    het d0-archief. De analyse op +0 heeft geen neerslag in het voorgaande uur.
    """
    pieces = {s:[] for s in stations}
    for path in sorted((root / "cache/native_archief" / model).glob("*.pkl")):
        # Ook voor uurmodellen volstaat één start per 6 uur voor de dagelijkse training.
        if int(path.stem[-2:]) % 6:
            continue
        run = pd.read_pickle(path)
        init = pd.Timestamp(run["init"])
        for key, df in run["stations"].items():
            if key not in pieces or not {"t2","td","rr"}.issubset(df.columns):
                continue
            block = df.loc[init+ONE:init+12*ONE, ["t2","td","rr"]].dropna()
            if not block.empty:
                pieces[key].append(block)
    result = {}
    for station, blocks in pieces.items():
        if blocks:
            series = pd.concat(blocks)
            result[station] = series[~series.index.duplicated(keep="last")].sort_index().add_suffix("_d0")
    return result


def snow_samples(root, obs):
    """KNMI S=1 in minstens één uur. Gebruik alleen volledig waargenomen lokale dagen."""
    frames = []
    for model in MODELS:
        recent = recent_snow_inputs(root, model, obs)
        for station, measured in obs.items():
            source = root / "cache/hindcast" / f"{model}_{station}.pkl"
            df = pd.read_pickle(source)[["t2_d0", "td_d0", "rr_d0"]] if source.exists() else None
            if station in recent:
                tail = recent[station]
                if df is not None and not df.dropna().empty:
                    last = df.dropna().index.max()
                    df = pd.concat([df.loc[:last], tail[tail.index > last]])
                else:
                    df = tail
            if df is None or df.empty or df.index.has_duplicates:
                continue
            idx = pd.date_range(df.index.min(), df.index.max(), freq="h")
            # Het laatste uur eindigt om 00 uur van de volgende dag. Ook bij zomer-/wintertijd.
            cut = np.flatnonzero(idx.tz_convert(ZONE).hour == 0)
            fields = df.reindex(idx).to_numpy(float)
            snow = measured.snow.reindex(idx).to_numpy(float)
            for hours in (23, 24, 25):
                start = cut[:-1][np.diff(cut) == hours]
                if not len(start):
                    continue
                ix = start[:, None] + np.arange(1, hours + 1)
                complete = np.isfinite(snow[ix]).all(1)
                if not complete.any():
                    continue
                ix, start = ix[complete], start[complete]
                ok, x = snow_features(*(fields[ix, i] for i in range(3)))
                if not ok.any():
                    continue
                frame = pd.DataFrame(x)
                frame["snow"] = snow[ix[ok]].max(1)
                frame["day"] = idx[start[ok]].tz_convert(ZONE).strftime("%Y-%m-%d")
                frame["model"] = model
                frame["station"] = station
                frames.append(frame)
    return pd.concat(frames, ignore_index=True)


def fit_snow(frame):
    from sklearn.ensemble import HistGradientBoostingClassifier
    features = [col for col in frame if isinstance(col, int)]
    def fit(sub):
        if sub.loc[sub.snow == 1, "day"].nunique() < 15:
            raise ValueError("Te weinig sneeuwdagen voor sneeuw-MOS")
        classifier = HistGradientBoostingClassifier(learning_rate=.07, max_iter=90, max_leaf_nodes=12,
            min_samples_leaf=100, l2_regularization=3., early_stopping=False, random_state=1)
        # Eén stationdag krijgt één stem, ongeacht het aantal modellen.
        weights = 1 / sub.groupby(["day", "station"]).snow.transform("size")
        return classifier.fit(sub[features].to_numpy(), sub.snow.to_numpy(), sample_weight=weights.to_numpy())

    # Toets een latere volledige winter, nooit losse willekeurige uren of stations uit dezelfde dag.
    train = frame[frame.day < "2025-09-01"]
    check = frame[(frame.day >= "2025-09-01") & (frame.day < "2026-09-01")].copy()
    check["p"] = fit(train).predict_proba(check[features].to_numpy())[:, 1]
    result = check.groupby(["day", "station"])[["snow", "p"]].mean()
    climatology = train.groupby(["day", "station"]).snow.mean().mean()
    report = dict(start=check.day.min(), end=check.day.max(), n=len(result), snow=int(result.snow.sum()),
                  brier=round(float(((result.snow - result.p)**2).mean()), 6),
                  reference=round(float(((result.snow - climatology)**2).mean()), 6))
    if not report["brier"] < report["reference"]:
        raise ValueError(f"Sneeuw-MOS haalt de referentie niet: {report}")
    return fit(frame), report


def rain_samples(root, obs, days=180):
    """Volledige 24-uursommen per native run en termijn, vergeleken met dezelfde KNMI-uren."""
    station_ids = list(obs)
    rain = pd.concat([obs[s].rain for s in station_ids], axis=1)
    last = rain.index.max()
    frames = []
    for model in MODELS:
        for path in sorted((root / "cache/native_archief" / model).glob("*.pkl")):
            # Eén gezamenlijke toets per 6 uur, ook voor de modellen die elk uur draaien.
            if int(path.stem[-2:]) % 6:
                continue
            if path.stem < (last - pd.Timedelta(days=days)).strftime("%Y%m%d%H"):
                continue
            run = pd.read_pickle(path)
            init = pd.Timestamp(run["init"])
            n = min(8, int((last - init) // pd.Timedelta(days=1)))
            if n < 1:
                continue
            hours = pd.date_range(init + ONE, periods=24*n, freq="h")
            forecast = np.full((len(hours), len(station_ids)), np.nan)
            for i, station in enumerate(station_ids):
                series = run["stations"].get(station)
                if series is None or "rr" not in series:
                    continue
                values = series.rr.to_numpy()
                indices = hours.get_indexer(series.index)
                valid = (indices >= 0) & (values >= 0) & (values <= 500)
                forecast[indices[valid], i] = values[valid]
            observed = rain.reindex(hours).to_numpy()
            for day in range(n):
                sl = slice(day*24, (day+1)*24)
                x, y = forecast[sl].sum(0), observed[sl].sum(0)
                valid = np.isfinite(x) & np.isfinite(y)
                if not valid.any():
                    continue
                frames.append(pd.DataFrame(dict(model=model, init=init, end=hours[sl][-1],
                    lead=np.searchsorted(LEADS, day*24+1), station=np.asarray(station_ids)[valid],
                    predicted=x[valid], observed=y[valid])))
    return pd.concat(frames, ignore_index=True)


def rain_weights(rows):
    """Vermenigvuldigingscorrectie behoudt droge uren. Wegen naar fout van de etmaalsom."""
    weights = {}
    for (model, lead), group in rows.groupby(["model", "lead"]):
        days = group.end.dt.normalize().nunique()
        if days < 10 or group.predicted.sum() <= 0:
            continue
        # Bij een kort archief de correctie naar 1 trekken met 30 dagen als voorkennis.
        ratio = group.observed.sum() / group.predicted.sum()
        scale = np.clip(1 + (ratio - 1)*days/(days+30), .67, 1.5)
        mse = ((group.predicted * scale - group.observed)**2).mean()
        weights[model, int(lead)] = (float(scale), 1 / max(.01, float(mse)))
    return weights


def fit_rain(rows):
    threshold = rows.end.max().floor("D") - pd.Timedelta(days=14)
    # Geen overlap tussen de verificatie-uren van de training en de latere proef.
    params = rain_weights(rows[rows.end <= threshold])
    test = rows[rows.end - pd.Timedelta(days=1) >= threshold].copy()
    test["scale"], test["weight"] = zip(*(params.get(k, (1., 0.)) for k in zip(test.model, test.lead)))
    test = test[test.weight > 0]
    test["product"] = test.predicted * test.scale * test.weight
    checks = test.groupby(["init", "end", "station"]).agg(
        n=("model", "size"), raw=("predicted", "mean"), y=("observed", "first"),
        total=("product", "sum"), w=("weight", "sum"))
    checks = checks[checks.n >= 2]
    if checks.empty:
        raise ValueError("Geen onafhankelijke toets voor de neerslagmix")
    def errors(x):
        return dict(mae=round(float(abs(x - checks.y).mean()), 3),
                    rmse=round(float(np.sqrt(((x-checks.y)**2).mean())), 3))
    report = dict(start=str(threshold.date()), end=str(rows.end.max().date()), n=len(checks),
                  mix=errors(checks.total/checks.w), equal=errors(checks.raw))
    return rain_weights(rows), report


def train(root):
    obs = {int(s): observations(root / f"cache/knmi_uur/uurgeg_{s}.zip")
           for s in json.loads((root / "cache/static/stations_static.json").read_text())
           if (root / f"cache/knmi_uur/uurgeg_{s}.zip").exists()}
    snow = snow_samples(root, obs)
    print("Sneeuwtraining", snow.shape, snow.day.min(), snow.day.max(), flush=True)
    classifier, snow_check = fit_snow(snow)
    print("Sneeuwtoets", snow_check, flush=True)
    rain = rain_samples(root, obs)
    weights, rain_check = fit_rain(rain)
    print("Neerslagtoets", rain_check, weights, flush=True)
    return dict(schema=VERSION, snow=classifier, rain=weights, check=dict(snow=snow_check, rain=rain_check))


def atomic(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        tmp.write(content)
    os.replace(tmp.name, path)


def sources(native):
    extra = getattr(native, "EXTRA", native.ROOT.parents[1] / "WGT-extra")
    return {
        "harmonie_nl": (native.ROOT / "harmonie_nl", "*/meta.json"),
        "icon_d2": (native.ROOT / "icon_d2", "*/meta.json"),
        "ecmwf_ifs": (native.ROOT.parent / "kaarten/runs", "*/processed/ecmwf_native_canvas_meta.json"),
        "ecmwf_aifs": (native.ROOT.parent / "AIFS-WGT", "*/processed/meta.json"),
        "gfs": (extra / "gfs", "*/meta.json"),
        "icon_eu": (extra / "icon_eu", "*/meta.json"),
    }


def read_models(now, hours, lat, lon, max_age):
    """Gebruik alleen al vastgezette WGT-runs. Een analyse op +0 is geen neerslaguur.
    Oudere runs mogen uitsluitend de reeds verstreken uren van vandaag aanvullen.
    """
    import wgt_native_data as native
    keys = ("temperature_2m", "dew_point_2m", "precipitation")
    for model, (folder, pattern) in sources(native).items():
        fields = {k:np.full((len(lat), len(hours)), np.nan, np.float32) for k in keys}
        lead = np.full(len(hours), np.nan)
        issuances = []
        for path in sorted(folder.glob(pattern), reverse=True):
            try:
                meta = json.loads(path.read_text())
                if (model == "ecmwf_ifs" and meta.get("schema_version") != 3 or
                        model in ("icon_eu", "gfs") and not meta.get("compleet")):
                    continue
                run = pd.Timestamp(meta["run_utc"])
                if run > now or run < min(now, hours[0]) - max_age[model]*ONE:
                    continue
                age = (hours-run)/ONE
                use = (age > 0) & ~np.isfinite(lead)
                if issuances or now - run > max_age[model]*ONE:
                    use &= (hours <= now) & (age <= max_age[model])
                if not use.any():
                    continue
                native.PINNED[model] = (path.parent, meta)
                data, times = native.sample(model, lat, lon, hours[0], len(hours)-1, keys)
                if not times.equals(hours):
                    raise ValueError("Uuras wijkt af")
                use &= np.isfinite(data["precipitation"]).any(0)
                if not use.any():
                    continue
                for field in keys:
                    fields[field][:,use] = data[field][:,use]
                lead[use] = age[use]
                issuances.append(run.isoformat())
                if (hours[0] > run) or np.isfinite(lead[hours <= now]).all():
                    break
            except (OSError, KeyError, ValueError, TypeError, struct.error) as exc:
                print(f"{model}: onbruikbare invoer {path.name}: {exc}", flush=True)
        if issuances and np.isfinite(lead[hours > now]).any():
            yield model, (fields["temperature_2m"], fields["dew_point_2m"],
                          fields["precipitation"], lead, issuances)


def radar(now, hours, lat, lon):
    """Twaalf geldige KNMI-radarvakken per uur en per cel. Geen aanvulling met nullen."""
    from accumulatie import raster
    from accumulatie.bron import ONTBREKEND
    from accumulatie.opslag import Archief
    from accumulatie.periode import umin
    out = np.full((len(lat), len(hours)), np.nan, np.float32)
    arch = Archief()
    row, col = raster.cel_van_lonlat(lon, lat)
    frames = arch.frames_tussen((hours[0]-ONE).to_pydatetime(), now.floor("h").to_pydatetime())
    inside = (row >= 0) & (col >= 0)
    for i, t in enumerate(hours):
        if t > now:
            break
        end = umin(t.to_pydatetime())
        keys = range(end-55, end+1, 5)
        if not all(k in frames for k in keys):
            continue
        data = np.stack([frames[k][0][np.where(inside, row, 0), np.where(inside, col, 0)] for k in keys])
        valid = inside & (data < ONTBREKEND).all(0)
        out[valid, i] = data[:, valid].sum(0) / 100.
    return out


def ensemble_snow(repo, dates, now, lat, lon, classifier):
    """Voor dag 3–8 de spreiding meenemen. Bereken P(S) per IFS-lid vóór middeling.

    Gebruik per dag één recente, complete directe ENS-run. Geen controlelid, geen
    dubbel getelde roosterpunten, geen externe API. Een hele pluim telt als één bron.
    """
    from scipy.spatial import cKDTree
    available = {}
    for path in repo.glob("pluim_trend_*.json"):
        try:
            doc = json.loads(path.read_bytes())
            for run in doc.get("runs", []):
                source = run.get("source", {})
                if (source.get("access") != "direct_grib2_range_requests" or
                        source.get("model") != "ecmwf_ifs025_ensemble"):
                    continue
                stamp = pd.Timestamp(run["run"])
                if not pd.Timedelta(0) <= now - stamp <= pd.Timedelta(hours=24):
                    continue
                point = (source["grid_latitude"], source["grid_longitude"])
                if not (50 <= point[0] <= 54.25 and 2.5 <= point[1] <= 8.25):
                    continue
                if point in available.get(stamp, {}):
                    continue
                idx = pd.to_datetime(run["times_ms"], unit="ms", utc=True)
                if not idx.equals(pd.date_range(stamp, periods=len(idx), freq="h")):
                    continue
                arrays = [np.asarray(run["members"][key], float) for key in
                          ("temperature_2m", "dew_point_2m", "precipitation")]
                if all(a.shape == (51, len(idx)) for a in arrays):
                    available.setdefault(stamp, {})[point] = (idx, [a[1:] for a in arrays])
        except (ValueError, KeyError, TypeError, OSError, AttributeError):
            continue
    result = {}
    for start, end in zip(dates[2:], dates[3:]):
        wanted = endpoints(start, end)
        for stamp in sorted(available, reverse=True):
            coords, blocks = [], []
            for (y, x), (idx, arrays) in available[stamp].items():
                sl = idx.get_indexer(wanted)
                if (sl <= 0).any():
                    continue
                coords.append((y * 111, x * 68))
                blocks.append([a[:, sl] for a in arrays])
            if len(coords) < 10:
                continue
            ok, features = snow_features(*np.stack(blocks, axis=1))
            if not ok.any():
                continue
            outcomes = np.full(ok.shape, np.nan)
            outcomes[ok] = classifier.predict_proba(features)[:, 1]
            complete = ok.all(1)
            if complete.sum() < 10:
                continue
            probabilities = outcomes[complete].mean(1)
            tree = cKDTree(np.asarray(coords)[complete])
            dist, ns = tree.query(np.column_stack((lat * 111, lon * 68)), k=4)
            w = np.where(dist <= 80, 1 / np.maximum(dist, .1)**2, 0)
            total = w.sum(1)
            values = np.divide((probabilities[ns] * w).sum(1), total, where=total > 0,
                               out=np.full(len(lat), np.nan))
            result[start] = values, stamp.isoformat()
            break
    return result


def daily_mix(fields, params, observed, ensemble=None):
    hourly, chance, names, snow_names = hourly_mix(fields, params, observed, ensemble)
    return hourly.sum(1), chance, names, snow_names


def period_sums(hourly, ends):
    # De uursom hoort bij het lokale beginuur, ook bij de klokwissel.
    starts = (ends - pd.Timedelta(hours=1)).tz_convert(ZONE)
    return {name: hourly[:, starts.hour // 6 == i].sum(1)
            for i, name in enumerate(("nacht", "ochtend", "middag", "avond"))}


def hourly_mix(fields, params, observed, ensemble=None):
    """Voeg eerst de modellen per uur samen. Vervang een gemeten uur precies één keer."""
    weight = np.zeros_like(observed, dtype=float)
    total = np.zeros_like(weight)
    probability = np.zeros(len(total))
    members = np.zeros(len(total), dtype=int)
    names, snow_names = [], []
    ens_ok = np.zeros(len(total), dtype=bool)
    if ensemble is not None:
        ens_ok = np.isfinite(ensemble) & (ensemble >= 0) & (ensemble <= 1)
        if ens_ok.any():
            snow_names.append("ecmwf_ens")
            probability[ens_ok] = ensemble[ens_ok]
            members[ens_ok] = 1
    for model, (t, td, rr, lead) in fields.items():
        valid = (rr >= 0) & (rr <= 500) & (lead > 0) & np.isfinite(lead)
        if not valid.any():
            continue
        buckets = np.searchsorted(LEADS, lead)
        coeff = [params["rain"].get((model, int(b)), (1., 0.)) for b in buckets]
        scale, w = np.asarray(coeff).T
        use = valid & (w > 0)
        if use.any():
            names.append(model)
            total += np.where(use, rr, 0) * (scale*w)
            weight += np.where(use, w, 0)
        # Eén kans per model voor het hele etmaal. Geen som van afhankelijke uurkansen.
        ok, x = snow_features(t, td, np.where(valid, rr, np.nan))
        if model == "ecmwf_ifs":
            x = x[~ens_ok[ok]]
            ok &= ~ens_ok
        if ok.any():
            snow_names.append(model)
            probability[ok] += params["snow"].predict_proba(x)[:,1]
            members[ok] += 1
    hourly = np.divide(total, weight, out=np.full_like(total, np.nan), where=weight > 0)
    measured = np.isfinite(observed) & (observed >= 0)
    amount = np.where(measured, observed, hourly)
    chance = np.divide(probability, members, out=np.full_like(probability, np.nan), where=members > 0)
    return amount, chance, names, snow_names


def encode(values, probability=False):
    a = np.asarray(values, float)
    if probability:
        valid = np.isfinite(a) & (a >= 0) & (a <= 1)
        packed = np.where(valid, np.floor(a * 100 + .5), 255).astype("u1")
    else:
        valid = np.isfinite(a) & (a >= 0) & (a <= 2000)
        packed = np.where(valid, np.floor(a * 10 + .5), -32768).astype("<i2")
    return base64.b64encode(packed.tobytes()).decode("ascii")


def forecast(root, params, now):
    if params["schema"] != VERSION:
        raise ValueError("Onbekend modelbestand")
    import config
    # Dezelfde celvolgorde als temperatuur. Er worden geen temperaturen uit de dagkaart afgeleid.
    grid = json.loads((config.OUT_DIR / "wgt_tx_dagen.json").read_text())["rooster"]
    lat = grid["lat0"] + grid["dlat"] * np.asarray(grid["iy"])
    lon = grid["lon0"] + grid["dlon"] * np.asarray(grid["ix"])
    dates = boundaries(now)
    hours = endpoints(dates[0], dates[-1])
    raw = dict(read_models(now, hours, lat, lon, config.MAX_RUN_AGE_H))
    if not raw:
        raise ValueError("Geen actuele WGT-invoer")
    try:
        ens = ensemble_snow(root.parent / "weerlab", dates, now, lat, lon, params["snow"])
    except (ValueError, KeyError, TypeError, OSError, ImportError) as exc:
        print(f"Pluim ontbreekt, behoud de afzonderlijke modellen: {exc}")
        ens = {}
    try:
        measured = radar(now, hours, lat, lon)
    except Exception as exc:
        print(f"Radar niet bruikbaar, behoud de modeluren: {exc}")
        measured = np.full((len(lat), len(hours)), np.nan)
    days = []
    for start, end in zip(dates, dates[1:]):
        ix = (hours > start) & (hours <= end)
        inputs = {m:(a[:,ix], b[:,ix], c[:,ix], l[ix]) for m,(a,b,c,l,_) in raw.items()}
        plume, cycle = ens.get(start, (None, None))
        hourly, snow, names, snow_names = hourly_mix(inputs, params, measured[:,ix], plume)
        rr = hourly.sum(1)
        parts = period_sums(hourly, hours[ix])
        measured_hours = hours[ix & np.isfinite(measured).any(0)]
        print(f"{start.date()} {int(ix.sum())} uur, {len(names)}/{len(snow_names)} modellen, "
              f"mm {np.isfinite(rr).sum()} cellen, sneeuw {np.isfinite(snow).sum()} cellen", flush=True)
        days.append(dict(label=str(start.date()), start=start.isoformat(), eind=end.isoformat(),
                         mm10=encode(rr), dagdelen_mm10={k: encode(v) for k, v in parts.items()},
                         sneeuw_pct=encode(snow, True), modellen=names,
                         sneeuw_modellen=snow_names, ens_run=cycle, radar_uren=len(measured_hours)))
    # Een storing in één bron mag niet leiden tot een leeg gepubliceerd bestand.
    if not all(any((np.frombuffer(base64.b64decode(day[field]), dtype=dtype) != missing).mean() >= .9
                   for day in days[:2]) for field,dtype,missing in
               [("mm10","<i2",-32768), ("sneeuw_pct","u1",255)]):
        raise ValueError("Onvoldoende dekking van de eerste twee dagen")
    return dict(schema=VERSION, versie="Weerlab neerslag-MOS", rooster=grid, dagen=days,
                gemaakt_utc=now.isoformat(timespec="seconds"), runs={m:data[4] for m,data in raw.items()},
                toets=params["check"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["train", "maak"])
    parser.add_argument("--wgt", type=Path, default=Path(__file__).resolve().parents[2] / "wgt")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    root = args.wgt.resolve()
    sys.path[:0] = [str(root), str(root.parent / "weerlab/scripts"), str(root.parent / "weerlab")]
    params = root / "model/neerslag_mos.pkl"
    if args.action == "train":
        atomic(args.output or params, pickle.dumps(train(root)))
    else:
        data = forecast(root, pickle.loads(params.read_bytes()), pd.Timestamp.now(tz="UTC"))
        dest = args.output or root.parent / "weerlab/wgt/wgt_neerslag.json"
        atomic(dest, json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode())


if __name__ == "__main__":
    main()
