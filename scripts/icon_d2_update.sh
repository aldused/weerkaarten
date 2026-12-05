#!/bin/bash
# ICON-D2 data update script
# Download DWD ICON-D2 GRIB2 data, exporteer naar binair, upload naar R2
cd "/Users/aldus/KNMI_Project/weerlab"

echo "$(date): ICON-D2 update gestart"

/usr/local/bin/python3 << 'PYEOF'
import os, sys, json, struct, time, bz2, tempfile
import numpy as np
import requests
import eccodes
import boto3
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

os.chdir("/Users/aldus/KNMI_Project/weerlab")
LOCAL_TZ = ZoneInfo("Europe/Amsterdam")
EXTENT = [0.5, 11.3, 49.0, 56.0]  # Zelfde bereik als Harmonie

# DWD heeft eind 2026 de oude regular-lat-lon-boom (icon-d2/grib, .bz2) opgeheven;
# nu alleen nog de v1-boom met het icosahedrale rooster (zelfde als ICON-D2-RUC).
DWD_BASE = "https://opendata.dwd.de/weather/nwp/v1/m/icon-d2/p"
R2_ENDPOINT = "https://05da71c7c88b8ce49fbb2c2d0a570416.r2.cloudflarestorage.com"
R2_ACCESS_KEY = "baf991003ce3e4075d91b89f8726bc0f"
R2_SECRET_KEY = "0f33229e2e03fe7bc7f9fdf7f9fa0acd5336c40718c6e25fe0b6a631ade8ac97"
R2_BUCKET = "weerlab-harmonie"

# Parameters om te downloaden: DWD naam → onze naam
PARAMS = {
    "t_2m":      {"naam": "temp",       "conv": lambda v: v - 273.15},     # K -> °C
    "td_2m":     {"naam": "dauwpunt",   "conv": lambda v: v - 273.15},
    "relhum_2m": {"naam": "rv",         "conv": lambda v: v},              # al in %
    "tot_prec":  {"naam": "cum_precip", "conv": lambda v: v},              # cumulatief mm
    "u_10m":     {"naam": "uw",         "conv": lambda v: v},              # m/s
    "v_10m":     {"naam": "vw",         "conv": lambda v: v},
    "vmax_10m":  {"naam": "windstoten", "conv": lambda v: v},              # m/s
    "clch":      {"naam": "hoog",       "conv": lambda v: v / 100.0},      # % -> fractie
    "clcm":      {"naam": "mid",        "conv": lambda v: v / 100.0},
    "clcl":      {"naam": "laag",       "conv": lambda v: v / 100.0},
    "vis":       {"naam": "zicht",      "conv": lambda v: v},              # m
    "cape_ml":   {"naam": "cape",       "conv": lambda v: v},              # J/kg
    "pmsl":      {"naam": "druk",       "conv": lambda v: v},              # Pa
    "aswdir_s":  {"naam": "stral_dir",  "conv": lambda v: np.maximum(v, 0)},  # W/m² direct
    "aswdifd_s": {"naam": "stral_dif",  "conv": lambda v: np.maximum(v, 0)},  # W/m² diffuus
    "dbz_cmax":  {"naam": "radar",      "conv": lambda v: v},                 # dBZ kolom-max
}

MAX_HOURS = 48

# 1. Bepaal laatste run — check alle mappen voor de nieuwste bestandsdatum
print("1. Laatste ICON-D2 run bepalen...")
from urllib.parse import unquote
MISSING = 9.9e30  # sentinel voor bitmap-missing
r = requests.get(f"{DWD_BASE}/T_2M/r/", timeout=15)
r.raise_for_status()
runs = []
for line in r.text.split("\n"):
    if 'href="' not in line:
        continue
    folder = unquote(line.split('href="')[1].split('"')[0].strip('/'))
    try:
        runs.append((datetime.strptime(folder, "%Y-%m-%dT%H:%M").replace(tzinfo=timezone.utc), folder))
    except ValueError:
        continue
runs.sort()
if not runs:
    print("   Geen runs gevonden!")
    raise SystemExit(1)

# Nieuwste run waarvan het laatste uur van alle velden binnen is
run_dt = run_folder = None
for dt, folder in reversed(runs):
    try:
        # Kernvelden; niet elk veld bestaat nog in de v1-boom (VIS ontbreekt sinds dec 2026)
        if all(requests.head(f"{DWD_BASE}/{n}/r/{folder}/s/PT{MAX_HOURS:03d}H00M.grib2",
                             timeout=10).status_code == 200 for n in ("T_2M", "TOT_PREC")):
            run_dt, run_folder = dt, folder
            break
    except requests.RequestException:
        continue
if run_dt is None:
    print("   Geen complete run gevonden")
    raise SystemExit(1)
print(f"   Nieuwste complete run: {run_folder}")

# Check of deze run al verwerkt is
run_utc_str = run_dt.strftime('%Y-%m-%dT%H:%M:%SZ')  # zelfde vorm als meta['run_utc']
if os.path.exists('icond2_canvas_meta.json'):
    with open('icond2_canvas_meta.json') as mf:
        old_meta = json.load(mf)
    if old_meta.get('run_utc') == run_utc_str:
        print(f'   Run {run_utc_str} al verwerkt, skip.')
        raise SystemExit(0)

print(f'   Nieuwe run: {run_utc_str}')

run_local = run_dt.astimezone(LOCAL_TZ)
_nl_dagen = ['maandag','dinsdag','woensdag','donderdag','vrijdag','zaterdag','zondag']
run_str = _nl_dagen[run_local.weekday()] + ' ' + run_local.strftime("%d.%m.%Y %H:%M LT")
print(f"   Run: {run_dt.strftime('%Y%m%d%Hz')} = {run_str}")

# 2. Download alle parameters
print(f"\n2. Downloaden ({len(PARAMS)} parameters x {MAX_HOURS+1} uren)...")
t0 = time.time()

all_data = {v["naam"]: [] for v in PARAMS.values()}
lats = lons = None

GRID_CACHE = "icond2_grid_coords.npz"
nn_source_idx = None

def read_grib_values(data):
    if not data or data[:4] != b"GRIB":
        raise ValueError("geen geldige GRIB ontvangen")
    with tempfile.NamedTemporaryFile(suffix=".grib2", delete=True) as t:
        t.write(data); t.flush()
        with open(t.name, "rb") as ff:
            mid = eccodes.codes_grib_new_from_file(ff)
            if mid is None:
                raise ValueError("kon GRIB niet lezen")
            eccodes.codes_set(mid, "missingValue", MISSING)
            v = eccodes.codes_get_values(mid)
            eccodes.codes_release(mid)
    v = v.astype(np.float64)
    v[v >= MISSING] = np.nan
    return v

def build_regrid(n_pts):
    """Nearest-neighbour van het icosahedrale rooster naar 0,02° binnen EXTENT."""
    glat = glon = None
    if os.path.exists(GRID_CACHE):
        try:
            c = np.load(GRID_CACHE)
            if int(c["n"]) == int(n_pts):
                glat, glon = c["lat"], c["lon"]
                print("   Gridcoördinaten uit cache")
        except Exception as e:
            print(f"   Cache onbruikbaar: {e}")
    if glat is None:
        for poging in range(1, 4):
            try:
                glat = read_grib_values(requests.get(f"{DWD_BASE}/CLAT/r/{run_folder}/s/PT000H00M.grib2", timeout=60).content)
                glon = read_grib_values(requests.get(f"{DWD_BASE}/CLON/r/{run_folder}/s/PT000H00M.grib2", timeout=60).content)
                break
            except Exception as e:
                print(f"   CLAT/CLON poging {poging} mislukt: {e}")
                glat = glon = None
                time.sleep(5)
        if glat is None:
            raise RuntimeError("CLAT/CLON konden niet geladen worden")
        if np.nanmax(np.abs(glat)) < 2:
            glat, glon = np.degrees(glat), np.degrees(glon)
        glon = np.where(glon > 180, glon - 360, glon)
        if len(glat) != n_pts:
            raise RuntimeError(f"CLAT heeft {len(glat)} punten, veld {n_pts}")
        np.savez(GRID_CACHE, lat=glat, lon=glon, n=np.array(int(n_pts)))
        print("   Gridcoördinaten gecachet")
    res = 0.02
    la = np.round(np.arange(EXTENT[2], EXTENT[3] + res / 2, res), 4)
    lo = np.round(np.arange(EXTENT[0], EXTENT[1] + res / 2, res), 4)
    from scipy.spatial import cKDTree
    m = np.where((glat >= EXTENT[2] - 1) & (glat <= EXTENT[3] + 1) &
                 (glon >= EXTENT[0] - 1) & (glon <= EXTENT[1] + 1))[0]
    cos_mid = np.cos(np.radians(np.mean(EXTENT[2:4])))
    tree = cKDTree(np.column_stack([glat[m], glon[m] * cos_mid]))
    lg, ag = np.meshgrid(lo, la)
    _, nn = tree.query(np.column_stack([ag.ravel(), lg.ravel() * cos_mid]))
    print(f"   Doelgrid: {len(la)}x{len(lo)} @ {res}° (nearest neighbour)")
    return la, lo, m[nn]

for hour in range(MAX_HOURS + 1):
    for dwd_name, info in PARAMS.items():
        url = f"{DWD_BASE}/{dwd_name.upper()}/r/{run_folder}/s/PT{hour:03d}H00M.grib2"
        vals_flat = None
        for poging in range(3):
            try:
                rr = requests.get(url, timeout=30)
                if rr.status_code == 200:
                    vals_flat = read_grib_values(rr.content)
                    break
                if rr.status_code == 404:
                    break
            except Exception:
                time.sleep(1)
        if vals_flat is None:
            if lats is not None:
                all_data[info["naam"]].append(np.full((len(lats), len(lons)), np.nan))
            else:
                all_data[info["naam"]].append(None)
            continue
        if nn_source_idx is None:
            print(f"   Ongestructureerd grid ({len(vals_flat)} punten), gridcoördinaten laden...")
            lats, lons, nn_source_idx = build_regrid(len(vals_flat))
        vals = info["conv"](vals_flat[nn_source_idx].reshape(len(lats), len(lons)))
        all_data[info["naam"]].append(vals)

    if hour % 12 == 0:
        print(f"   Uur {hour}/{MAX_HOURS} ({time.time()-t0:.0f}s)")

print(f"   Download klaar in {time.time()-t0:.0f}s")
if lats is None:
    print("FOUT: Geen data ontvangen!")
    raise SystemExit(1)
for _k in all_data:
    all_data[_k] = [np.full((len(lats), len(lons)), np.nan) if d is None else d for d in all_data[_k]]

# Lats van noord naar zuid -> zuid naar noord
if lats is not None and lats[0] > lats[-1]:
    lats = lats[::-1]
    for key in all_data:
        all_data[key] = [d[::-1, :] if d is not None else d for d in all_data[key]]

# Uurlijkse neerslag
hourly_precip = []
for i in range(1, len(all_data["cum_precip"])):
    diff = all_data["cum_precip"][i] - all_data["cum_precip"][i-1]
    hourly_precip.append(np.maximum(np.nan_to_num(diff, nan=0), 0))

# Windstoten: vmax_10m is al in m/s, maar we moeten U en V splitsen
# vmax_10m is scalar, niet vector — we slaan het op als 2-component met V=0
windstoten_uv = [(all_data["windstoten"][i], np.zeros_like(all_data["windstoten"][i]))
                 for i in range(1, len(all_data["windstoten"]))]

# 3. Crop en exporteer
print("\n3. Exporteren...")
lat_idx_all = np.where((lats >= EXTENT[2]) & (lats <= EXTENT[3]))[0]
lon_idx_all = np.where((lons >= EXTENT[0]) & (lons <= EXTENT[1]))[0]
STRIDE = 2  # detailweergave: 2.2km → ~4.4km (neerslag blijft native 2.2km)
lat_idx = lat_idx_all[::STRIDE]; lon_idx = lon_idx_all[::STRIDE]
c_lats = lats[lat_idx]; c_lons = lons[lon_idx]
n_lat = len(c_lats); n_lon = len(c_lons)
n_steps = min(MAX_HOURS, len(hourly_precip))
print(f"   Crop grid: {n_lat}x{n_lon} (stride {STRIDE}), {n_steps} uur")

def crop(d):
    return np.asarray(d[np.ix_(lat_idx, lon_idx)], dtype=np.float32)  # behoud ontbrekende roosterpunten

def write_bin(fn, data_list, nc=1, al_gecropt=False):
    # al_gecropt=True voor velden die al op het uitvoerrooster staan; die
    # nogmaals door crop() halen zou de index-selectie dubbel toepassen.
    zet = (lambda d: np.asarray(d, dtype=np.float32)) if al_gecropt else crop
    with open(fn, "wb") as f:
        f.write(struct.pack("<HHHH", n_lat, n_lon, len(data_list), nc))
        f.write(b"\x00" * 8)
        for item in data_list:
            if nc == 1:
                f.write(zet(item).tobytes())
            else:
                for comp in item:
                    f.write(zet(comp).tobytes())
    print(f"   {fn}: {os.path.getsize(fn)/1024/1024:.1f} MB")

# Neerslag op volledige modelresolutie (geen stride), uint8 sqrt-gecodeerd:
# q = round(sqrt(mm)*scale) → scale 16: max 254 mm/u; scale 12: max 451 mm.
# Header-byte 8 = dtype 1 zodat de viewer weet dat het uint8-sqrt is.
n_lat_hr = len(lat_idx_all); n_lon_hr = len(lon_idx_all)
# q = round(waarde**(1/power)*scale); de exponent staat als 'power' in de meta.
# Zie harmonie_update.sh voor waarom de wortel met scale 16 te grof was
# onderaan (één representeerbare waarde tussen 0,03 en 0,06 mm/u) en tegelijk
# overbemeten bovenaan (hoogste byte in de praktijk 93 van de 255).
def write_bin_u8hr(fn, data_list, scale, power=2):
    inv = 1.0 / power
    with open(fn, "wb") as f:
        f.write(struct.pack("<HHHH", n_lat_hr, n_lon_hr, len(data_list), 1))
        f.write(bytes([1]) + b"\x00" * 7)
        for item in data_list:
            sub = np.nan_to_num(item[np.ix_(lat_idx_all, lon_idx_all)], nan=0)
            q = np.clip(np.round(np.maximum(sub, 0) ** inv * scale), 0, 255).astype(np.uint8)
            f.write(q.tobytes())
    print(f"   {fn}: {os.path.getsize(fn)/1024/1024:.1f} MB (full-res {n_lat_hr}x{n_lon_hr})")

PREFIX = "icond2"
write_bin_u8hr(f"{PREFIX}_data_neerslag.bin", hourly_precip[:n_steps], 50, 3)
_cumul_acc = None
_cumul_list = []
for _p in hourly_precip[:n_steps]:
    _p2 = np.maximum(np.nan_to_num(_p, nan=0), 0)
    _cumul_acc = _p2.copy() if _cumul_acc is None else _cumul_acc + _p2
    _cumul_list.append(_cumul_acc)
write_bin_u8hr(f"{PREFIX}_data_cumul.bin", _cumul_list, 32, 3)
# Gesimuleerde radar: DWD dbz_cmax = kolom-max reflectiviteit in dBZ (instantaan)
_radar = all_data.get("radar", [])
has_radar = len(_radar) > 1 and any(d is not None for d in _radar[1:])
if has_radar:
    _radar_clip = [np.maximum(np.nan_to_num(d, nan=0), 0) for d in _radar[1:n_steps+1]]
    write_bin_u8hr(f"{PREFIX}_data_radar.bin", _radar_clip, 3, 1)
write_bin(f"{PREFIX}_data_temp.bin", all_data["temp"][1:n_steps+1])
write_bin(f"{PREFIX}_data_dauwpunt.bin", all_data["dauwpunt"][1:n_steps+1])
write_bin(f"{PREFIX}_data_rv.bin", all_data["rv"][1:n_steps+1])
write_bin(f"{PREFIX}_data_bewolking.bin",
          list(zip(all_data["hoog"][1:n_steps+1], all_data["mid"][1:n_steps+1], all_data["laag"][1:n_steps+1])), 3)
write_bin(f"{PREFIX}_data_wind.bin",
          list(zip(all_data["uw"][1:n_steps+1], all_data["vw"][1:n_steps+1])), 2)
write_bin(f"{PREFIX}_data_windstoten.bin", windstoten_uv[:n_steps], 2)
write_bin(f"{PREFIX}_data_zicht.bin", all_data["zicht"][1:n_steps+1])
write_bin(f"{PREFIX}_data_cape.bin", all_data["cape"][1:n_steps+1])
write_bin(f"{PREFIX}_data_druk.bin", all_data["druk"][1:n_steps+1])

# Straling: DWD aswdir_s/aswdifd_s zijn GEMIDDELDEN sinds run-start.
# De-averaging naar uurgemiddelde: F_h = A_h*h - A_{h-1}*(h-1).
def deavg_uur(series, n):
    out = []
    for h in range(1, n + 1):
        a1 = np.nan_to_num(series[h], nan=0)
        a0 = np.nan_to_num(series[h-1], nan=0)
        out.append(np.maximum(a1 * h - a0 * (h - 1), 0))
    return out

_heeft_zon = False
_stral_dir = all_data.get("stral_dir", [])
_stral_dif = all_data.get("stral_dif", [])
if _stral_dir and _stral_dif and len(_stral_dir) > n_steps:
    _dir_h = deavg_uur(_stral_dir, n_steps)
    _dif_h = deavg_uur(_stral_dif, n_steps)
    _stral = [d + f for d, f in zip(_dir_h, _dif_h)]
    write_bin(f"{PREFIX}_data_straling.bin", _stral)
    # Dagsom: reset om middernacht lokale tijd (Kachelmann-conventie)
    _cs_acc = None; _cs_list = []; _prev_date = None
    for _i, _s in enumerate(_stral):
        _d = (run_dt + timedelta(hours=_i + 1)).astimezone(LOCAL_TZ).date()
        if _cs_acc is None or _d != _prev_date:
            _cs_acc = _s.copy()
        else:
            _cs_acc = _cs_acc + _s
        _prev_date = _d
        _cs_list.append(_cs_acc)
    write_bin(f"{PREFIX}_data_cumstraling.bin", _cs_list)

    # Zonneschijnduur uit de directe straling, volgens de WMO-regel
    # (DNI boven 120 W/m²). Zelfde rekenregel als Open-Meteo hanteert voor de
    # modellen die hun zonneschijn kant-en-klaar leveren, zodat de modellen in
    # het vierluik onderling vergelijkbaar blijven.
    try:
        sys.path.insert(0, "/Users/aldus/KNMI_Project/weerlab/scripts")
        from zonuren import zonminuten_uit_direct
        _zon_tijden = [run_dt + timedelta(hours=h) for h in range(1, len(_dir_h) + 1)]
        _zon = zonminuten_uit_direct(np.stack([crop(d) for d in _dir_h]),
                                     _zon_tijden, c_lats, c_lons, model="icon_d2")
        write_bin(f"{PREFIX}_data_zon.bin", [_zon[i] for i in range(_zon.shape[0])],
                  al_gecropt=True)
        _heeft_zon = True
    except Exception as _zon_exc:
        # De zonneschijnlaag is aanvullend; de rest van de run mag er niet op
        # stuklopen. Zonder bin blijft de laag simpelweg uit de meta.
        print(f"   [waarschuwing] zonneschijn overgeslagen: {_zon_exc}")

# 4. Metadata
print("\n4. Metadata...")
times_str = []
for h in range(1, n_steps + 1):
    dt_valid = run_dt + timedelta(hours=h)
    times_str.append(dt_valid.astimezone(LOCAL_TZ).strftime("%Y-%m-%dT%H:%M"))

meta = {
    "model": "ICON-D2",
    "run": run_str,
    "run_utc": run_dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
    "bijgewerkt": (lambda d: str(d.day) + ' ' + ['januari','februari','maart','april','mei','juni','juli','augustus','september','oktober','november','december'][d.month-1] + d.strftime(' %Y %H:%M'))(datetime.now(tz=LOCAL_TZ)),
    "uren": len(times_str),
    "tijden": times_str,
    "grid": {
        "n_lat": n_lat, "n_lon": n_lon,
        "lat_min": float(c_lats[0]), "lat_max": float(c_lats[-1]),
        "lon_min": float(c_lons[0]), "lon_max": float(c_lons[-1]),
    },
    "parameters": {
        "neerslag":   {"file": f"{PREFIX}_data_neerslag.bin",   "components": 1, "label": "Uurlijkse neerslag (mm/u)",
                       "dtype": "u8sqrt", "scale": 50, "power": 3,
                       "grid": {"n_lat": n_lat_hr, "n_lon": n_lon_hr,
                                "lat_min": float(lats[lat_idx_all[0]]), "lat_max": float(lats[lat_idx_all[-1]]),
                                "lon_min": float(lons[lon_idx_all[0]]), "lon_max": float(lons[lon_idx_all[-1]])}},
        "cumul":      {"file": f"{PREFIX}_data_cumul.bin",     "components": 1, "label": "Cumulatieve neerslag (mm)",
                       "dtype": "u8sqrt", "scale": 32, "power": 3,
                       "grid": {"n_lat": n_lat_hr, "n_lon": n_lon_hr,
                                "lat_min": float(lats[lat_idx_all[0]]), "lat_max": float(lats[lat_idx_all[-1]]),
                                "lon_min": float(lons[lon_idx_all[0]]), "lon_max": float(lons[lon_idx_all[-1]])}},
        "temp":       {"file": f"{PREFIX}_data_temp.bin",       "components": 1, "label": "Temperatuur 2m (°C)"},
        "dauwpunt":   {"file": f"{PREFIX}_data_dauwpunt.bin",   "components": 1, "label": "Dauwpuntstemperatuur 2m (°C)"},
        "rv":         {"file": f"{PREFIX}_data_rv.bin",         "components": 1, "label": "Relatieve vochtigheid (%)"},
        "bewolking":  {"file": f"{PREFIX}_data_bewolking.bin",  "components": 3, "label": "Bewolking (hoog/midden/laag)"},
        "wind":       {"file": f"{PREFIX}_data_wind.bin",       "components": 2, "label": "Wind 10m (Bft)"},
        "windstoten": {"file": f"{PREFIX}_data_windstoten.bin", "components": 2, "label": "Windstoten 10m (km/u)"},
        "zicht":      {"file": f"{PREFIX}_data_zicht.bin",      "components": 1, "label": "Zicht"},
        "cape":       {"file": f"{PREFIX}_data_cape.bin",       "components": 1, "label": "CAPE (J/kg)"},
        "druk":       {"file": f"{PREFIX}_data_druk.bin",       "components": 1, "label": "Luchtdruk (hPa)"},
        "straling":     {"file": f"{PREFIX}_data_straling.bin",     "components": 1, "label": "Globale straling (W/m²)"},
        "cumstraling":  {"file": f"{PREFIX}_data_cumstraling.bin",  "components": 1, "label": "Straling dagsom (Wh/m², reset middernacht)"},
    },
    "overlay": "harmonie_overlay.png",
}
if _heeft_zon:
    meta["parameters"]["zon"] = {"file": f"{PREFIX}_data_zon.bin", "components": 1,
                                 "label": "Zonneschijn (minuten per uur)"}
if has_radar:
    meta["parameters"]["radar"] = {
        "file": f"{PREFIX}_data_radar.bin", "components": 1,
        "label": "Gesimuleerde radar dbz_cmax (dBZ, instantaan)",
        "dtype": "u8sqrt", "scale": 3, "power": 1,
        "grid": {"n_lat": n_lat_hr, "n_lon": n_lon_hr,
                 "lat_min": float(lats[lat_idx_all[0]]), "lat_max": float(lats[lat_idx_all[-1]]),
                 "lon_min": float(lons[lon_idx_all[0]]), "lon_max": float(lons[lon_idx_all[-1]])}}
with open(f"{PREFIX}_canvas_meta.json", "w") as f:
    json.dump(meta, f, indent=2, ensure_ascii=False)

# 5. Upload naar R2
print("\n5. Uploaden naar R2...")
s3 = boto3.client("s3",
    endpoint_url=R2_ENDPOINT,
    aws_access_key_id=R2_ACCESS_KEY,
    aws_secret_access_key=R2_SECRET_KEY,
    region_name="auto")

bestanden = [f"{PREFIX}_canvas_meta.json"]
for f2 in sorted(os.listdir(".")):
    if f2.startswith(f"{PREFIX}_data_") and f2.endswith(".bin"):
        bestanden.append(f2)

import gzip as _gzip
for f2 in bestanden:
    ct = "application/json" if f2.endswith(".json") else "application/octet-stream"
    # Gzip bij upload: browser decomprimeert transparant via Content-Encoding,
    # halveert (float32) tot vijfvoudig verkleint (uint8) de downloadtijd.
    with open(f2, "rb") as fh:
        body = _gzip.compress(fh.read(), compresslevel=6)
    s3.put_object(Bucket=R2_BUCKET, Key=f2, Body=body,
                  ContentType=ct, ContentEncoding="gzip")
    print(f"   {f2} ({os.path.getsize(f2)/1024/1024:.1f} MB → {len(body)/1024/1024:.1f} MB gz)")

# Point-major kopie voor /model-point. Ongecomprimeerd is hier noodzakelijk:
# alleen dan kan de Worker met één byte-range alle uren rond een locatie lezen.
from scripts.build_point_source import build_point_source
_, point_files = build_point_source(
    "icond2", f"{PREFIX}_canvas_meta.json", "/tmp/weerlab-point-source"
)
for point_file in point_files:
    point_key = f"point-source/icond2/{point_file.name}"
    point_ct = "application/json" if point_file.suffix == ".json" else "application/octet-stream"
    s3.upload_file(str(point_file), R2_BUCKET, point_key, ExtraArgs={
        "ContentType": point_ct,
        "CacheControl": "public, max-age=60",
    })
    print(f"   {point_key} ({point_file.stat().st_size/1024/1024:.1f} MB, range-ready)")

print(f"\nKlaar! ICON-D2 run {run_str}, {n_steps} uur")
PYEOF

cloud_update_status=$?
if [ "$cloud_update_status" -ne 0 ]; then exit "$cloud_update_status"; fi
/usr/local/bin/python3 scripts/icon_cloud_height.py --model icond2 --upload || exit 1

# Publish an immutable map snapshot only after the source update succeeded.
icon_update_status=$?
if [ "$icon_update_status" -ne 0 ]; then exit "$icon_update_status"; fi
bash ecmwf_weerradar/harmonie-publish/publish.sh icond2 || exit 1

/usr/local/bin/python3 scripts/icond2_tijdseries.py --publish || exit 1

echo "$(date): ICON-D2 update klaar"
