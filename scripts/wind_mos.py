"""Wind-MOS op gekoppelde DWD-/KNMI-stations. Train op eerdere runs, voorspel volledige lokale dagdelen."""
import argparse
import gzip
import io
import json
import zipfile
from bisect import bisect_right
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge

SITE = Path(__file__).resolve().parents[1]
PERIODS = json.loads((SITE / 'mosmix-periods.json').read_text())
TZ = PERIODS['timezone']
HOUR = pd.Timedelta(hours=1)
HORIZON = 168
NATIVE = ('harmonie_nl', 'icon_d2')
TARGETS = ('speed', 'gust', 'direction')
BFT = [.3, 1.6, 3.4, 5.5, 8, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7]


def stations_for(product, meta):
    result = {}
    for name, (lon, lat) in product['stations'].items():
        distances = {k: np.hypot((s['lon'] - lon) * 68, (s['lat'] - lat) * 111) for k, s in meta.items()}
        key = min(distances, key=distances.get)
        if distances[key] <= 5:
            result[name] = int(key)
    return result


def windows(issue):
    day = issue.tz_convert(TZ).normalize().tz_localize(None)
    for date in pd.date_range(day, periods=9, freq='D'):
        for part in PERIODS['parts']:
            start, end = [(date + n * HOUR).tz_localize(TZ).tz_convert('UTC') for n in (part['start'], part['end'])]
            if issue < start and end <= issue + HORIZON * HOUR:
                yield start, end, part['id']


def heading(speed, direction):
    """Speed-weighted meteorological origin. NaN for calm, variable or missing hours."""
    if not np.isfinite(speed).all() or speed.mean() < .3:
        return np.nan
    moving = speed > 0
    d = direction[moving]
    if not np.isfinite(d).all() or np.any((d < 0) | (d > 360)):
        return np.nan
    vector = np.sum(speed[moving] * np.exp(1j * np.radians(d)))
    return np.degrees(np.angle(vector)) % 360 if abs(vector) >= .15 * speed.sum() else np.nan


def wind_obs(cache, station):
    path = cache / 'knmi_uur' / f'uurgeg_{station}.zip'
    with zipfile.ZipFile(path) as archive:
        data = archive.read(archive.namelist()[0]).decode('latin1')
    header = data.index('# STN,YYYYMMDD')
    frame = pd.read_csv(io.StringIO(data[header+2:]), skipinitialspace=True,
                        usecols=['YYYYMMDD','HH','DD','FF','FH','FX'], na_values=[' '])
    frame.index = (pd.to_datetime(frame.YYYYMMDD, format='%Y%m%d', utc=True)
                   + pd.to_timedelta(frame.HH, unit='h'))
    values = frame[['FH','FF','DD','FX']].astype(float)
    values[['FH','FF','FX']] = values[['FH','FF','FX']].where(values[['FH','FF','FX']] >= 0) / 10
    values['DD'] = values.DD.where(values.DD.between(1, 360))  # 0 = windstil, 990 = variabel
    return values


def native_files(cache):
    return {m: sorted((cache / 'native_archief' / m).glob('*.pkl')) for m in NATIVE}


def native_at(files, issue):
    # Conservative availability: a run must have started at least 6 h before MOSMIX.
    result = {}
    for model, paths in files.items():
        limit = (issue - 6 * HOUR).strftime('%Y%m%d%H')
        idx = bisect_right(paths, limit, key=lambda p: p.stem) - 1
        if idx >= 0:
            run = pd.read_pickle(paths[idx])
            if 6 * HOUR <= issue - run['init'] <= 18 * HOUR:
                result[model] = run['stations']
    return result


def hour_slice(frame, start, end):
    return frame.reindex(pd.date_range(start, end, freq='h')).to_numpy(dtype=float)


def samples(product, meta, files, observations=None):
    issue = pd.Timestamp(product['run'])
    runs = native_at(files, issue)
    periods = list(windows(issue))
    if observations is not None:
        # Only backtest a full period if this snapshot was already available at its start.
        captured = pd.Timestamp(product['bijgewerkt'])
        if captured.tzinfo is None:
            captured = captured.tz_localize(TZ, ambiguous=False)
        periods = [p for p in periods if p[0] >= captured]
    output = []
    for name, station in stations_for(product, meta).items():
        source = product['data'].get(name, {})
        if product.get('runs', {}).get(name, product['run']) != product['run'] or 'tijden_utc' not in source:
            continue
        times = pd.to_datetime(source['tijden_utc'], utc=True)
        if times.has_duplicates or not times.is_monotonic_increasing:
            continue
        if any(len(source.get(k, [])) != len(times) for k in ('FF','DD','FX1')):
            continue
        frame = pd.DataFrame({k: source[k] for k in ('FF','DD','FX1')}, index=times, dtype=float)
        frame[['FF','FX1']] = frame[['FF','FX1']].where(frame[['FF','FX1']] >= 0) / 3.6
        for model in NATIVE:
            other = runs.get(model, {}).get(station)
            frame[model] = other.u if other is not None else np.nan
        obs = observations.get(station) if observations is not None else None
        if observations is not None and obs is None:
            continue
        for start, end, part in periods:
            if obs is not None and end > obs.index[-1]:
                continue
            ff, dd, fx, harmonie, icon = hour_slice(frame, start, end).T
            values = dict(speed=ff[:-1].mean(), direction=heading(ff[:-1], dd[:-1]), gust=fx[1:].max())
            if not np.isfinite(values['speed']):
                continue
            row = dict(station=station, issue=issue, start=start, end=end, part=part,
                       lead=(start-issue)/HOUR, harmonie=harmonie[:-1].mean(), icon=icon[:-1].mean(), **values)
            if obs is not None:
                fh, inst, direct, peak = hour_slice(obs, start, end).T
                row.update(y_speed=fh[1:].mean(), y_direction=heading(inst[:-1], direct[:-1]), y_gust=peak[1:].max())
            output.append(row)
    return pd.DataFrame(output)


def design(df):
    # Corrections relative to MOSMIX. Missing native guidance contributes zero anomaly.
    d = np.radians(df.direction)
    return np.column_stack([df.speed/5, (df.gust/2-df.speed).fillna(0)/4,
                            (df.harmonie-df.speed).fillna(0)/3, (df.icon-df.speed).fillna(0)/3,
                            np.sin(d).fillna(0), np.cos(d).fillna(0), df.lead/HORIZON,
                            *[df.part.eq(p['id']) for p in PERIODS['parts']]])


def delta(angle):
    return (angle + 180) % 360 - 180


def coefficients(df, target):
    sub = df.dropna(subset=[target, 'y_'+target])
    if len(sub) < 60 or sub.start.nunique() < 24:
        return None
    diff = sub['y_'+target] - sub[target]
    if target == 'direction':
        # Fit cosine/sine of the rotation, continuous through north and ±180.
        angle = np.radians(delta(diff))
        diff = np.column_stack([np.cos(angle), np.sin(angle)])
    weights = 1 / sub.groupby('start').start.transform('size')
    fit = Ridge(alpha=12).fit(design(sub), diff, sample_weight=weights)
    return [fit.coef_.tolist(), fit.intercept_.tolist()]


def predicted(df, target, weights):
    raw = df[target].to_numpy().copy()
    if weights is None:
        return raw
    correction = design(df) @ np.asarray(weights[0]).T + np.asarray(weights[1])
    if target == 'direction':
        rotation = np.degrees(np.arctan2(correction[:, 1], correction[:, 0]))
        return (raw + np.clip(rotation, -30, 30)) % 360
    # Bound extrapolation in conditions outside the short training record.
    limit = np.maximum(1, .30 * raw)
    return np.maximum(0, raw + np.clip(correction, -limit, limit))


def error(obs, fc, target):
    return np.abs(delta(obs-fc) if target == 'direction' else obs-fc)


def train(df):
    models = {}
    for station, group in df.groupby('station'):
        cut = group.end.max().floor('D') - pd.Timedelta(days=5)
        fit = group[group.end < cut - 24 * HOUR]
        check = group[group.issue >= cut]
        station_model = {}
        for target in TARGETS:
            weights = coefficients(fit, target)
            val = check.dropna(subset=['y_'+target, target])
            if weights is None or val.start.nunique() < 8:
                continue
            obs = val['y_'+target]
            if error(obs, predicted(val, target, weights), target).mean() < error(obs, val[target], target).mean():
                station_model[target] = coefficients(group, target)
        models[str(station)] = station_model
    return models


def predict(df, models):
    out = df.copy()
    for station, g in df.groupby('station'):
        for target in TARGETS:
            out.loc[g.index, 'p_'+target] = predicted(g, target, models.get(str(station), {}).get(target))
    out['p_gust'] = np.maximum(out.p_speed, out.p_gust)
    out.loc[out.p_speed < .3, 'p_direction'] = np.nan
    return out


def scores(df):
    result = {}
    for target in TARGETS:
        g = df.dropna(subset=[target,'y_'+target,'p_'+target])
        if g.empty:
            continue
        factor = 3.6 if target == 'gust' else 1
        result[target] = {k: round(float(error(g['y_'+target], g[col], target).mean()*factor), 2)
                          for k,col in [('dwd',target), ('mos','p_'+target)]}
        result[target]['n'] = len(g)
    return result


def save(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(obj, ensure_ascii=False, allow_nan=False, separators=(',', ':')))
    tmp.replace(path)


def fit_archive(cache, meta, files, model_path, now):
    obs = {int(s): wind_obs(cache, int(s)) for s in meta if (cache/'knmi_uur'/f'uurgeg_{s}.zip').exists()}
    rows = []
    for path in sorted((cache/'mosmix_archief').glob('*.json.gz')):
        with gzip.open(path) as f:
            product = json.load(f)
        if not product.get('wind_definition') or pd.Timestamp(product['run']) < now - 100*24*HOUR:
            continue
        rows.append(samples(product, meta, files, obs))
    df = pd.concat(rows, ignore_index=True)
    df = df[df.end < now - 24*HOUR].dropna(subset=['y_speed'])
    cutoff = df.issue.min().ceil('D') + pd.Timedelta(days=16)
    predictions = []
    while cutoff <= df.issue.max():
        past = df[df.end < cutoff - 24*HOUR]
        test = df[(df.issue >= cutoff) & (df.issue < cutoff + 7*24*HOUR)]
        if len(past) and len(test):
            predictions.append(predict(test, train(past)))
        cutoff += 7*24*HOUR
    held = pd.concat(predictions)
    report = dict(vanaf=str(held.start.min().tz_convert(TZ).date()), tot=str(held.end.max().tz_convert(TZ).date()),
                  stations=int(held.station.nunique()), dagdelen=int(held[['station','start']].drop_duplicates().shape[0]),
                  totaal=scores(held), per_dagdeel={p:scores(g) for p,g in held.groupby('part')},
                  per_termijn={str(i+1):scores(g) for i,g in held.groupby((held.lead//24).astype(int))})
    save(model_path, dict(model=train(df), verificatie=report))
    print(report['vanaf'], report['tot'], report['totaal'], flush=True)


def live(product, meta, files, model, output, now):
    issue = pd.Timestamp(product['run'])
    if not pd.Timedelta(0) <= now - issue <= 24*HOUR:
        raise ValueError(f'Verouderde of toekomstige MOSMIX-run {issue}')
    df = samples(product, meta, files)
    if df.empty:
        raise ValueError('Geen volledige dagdelen')
    df = df[df.end > now]
    if df.empty:
        raise ValueError('Geen actuele dagdelen')
    df = predict(df, model['model'])
    periods = []
    for start, group in df.groupby('start'):
        values = {}
        for r in group.itertuples():
            values[str(r.station)] = dict(bft=int(np.searchsorted(BFT, r.p_speed, side='right')),
                                          richting=round(r.p_direction)%360 if np.isfinite(r.p_direction) else None,
                                          stoot=round(r.p_gust*3.6) if np.isfinite(r.p_gust) else None)
        periods.append(dict(start=start.isoformat(), einde=group.end.iloc[0].isoformat(),
                            dagdeel=group.part.iloc[0], waarden=values))
    stations = {str(s):{k:meta[str(s)][k] for k in ('naam','lat','lon')} for s in df.station.unique()}
    save(output, dict(run=issue.isoformat(), stations=stations, perioden=periods, verificatie=model['verificatie']))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=['train','forecast'])
    parser.add_argument('--wgt', type=Path, default=SITE.parent/'wgt')
    parser.add_argument('--model', type=Path)
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    cache = args.wgt/'cache'
    model_path = args.model or args.wgt/'model'/'wind_mos.json'
    meta = json.loads((cache/'static'/'stations_static.json').read_text())
    now = pd.Timestamp.now(tz='UTC')
    files = native_files(cache)
    if args.mode == 'train':
        fit_archive(cache, meta, files, model_path, now)
    else:
        site = args.wgt.parent/'weerlab'
        product = json.loads((site/'mosmix_uurlijks_nl.json').read_text())
        live(product, meta, files, json.loads(model_path.read_text()), args.output or site/'wgt'/'wgt_wind.json', now)


if __name__ == '__main__':
    main()
