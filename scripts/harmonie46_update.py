#!/usr/bin/env python3
"""Download en converteer de experimentele KNMI HARMONIE-AROME Cy46 P1-run.

Cy46 wordt bewust naast Cy43 gepubliceerd. De bron is GRIB2; de uitvoer gebruikt
dezelfde compacte canvasindeling als de bestaande Weerlab-modelkaarten.
"""

from __future__ import annotations

import argparse
import contextlib
import json
import os
import re
import struct
import tarfile
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import eccodes
import numpy as np
import requests
from harmonie_precip import rain_rate_mm_h, rain_rate_to_dbz, RADAR_METHOD
from knmi_credentials import open_data_sleutel
from neerslag_controle import Neerslag, controleer, ontbrekende_cellen
from run_administratie import Administratie, RunAfgekeurd


ROOT = Path(__file__).resolve().parents[1]
DATASET = "harmonie_arome_cy46_p1"
VERSION = "1.0"
PREFIX = "harmonie46"
META_FILE = ROOT / f"{PREFIX}_canvas_meta.json"
EXTENT = (0.5, 12.5, 47.5, 56.5)
LOCAL_TZ = ZoneInfo("Europe/Amsterdam")
TEMP_LEVELS = (2, 50, 100, 200, 300)
WIND_LEVELS = (10, 50, 100, 200, 300)


def api_key() -> str:
    key = os.environ.get("KNMI_API_KEY", "").strip()
    if key:
        return key
    # Zelfde lokaal geconfigureerde sleutel als de Cy43-pijplijn.
    return open_data_sleutel()


@contextlib.contextmanager
def atomic(path: Path, mode: str = "wb"):
    tmp = path.with_name(path.name + ".tmp")
    try:
        with tmp.open(mode) as handle:
            yield handle
        os.replace(tmp, path)
    except BaseException:
        tmp.unlink(missing_ok=True)
        raise


def latest_file(session: requests.Session, name: str | None = None) -> dict:
    url = f"https://api.dataplatform.knmi.nl/open-data/v1/datasets/{DATASET}/versions/{VERSION}/files"
    response = session.get(
        url,
        params={"maxKeys": 1, "orderBy": "created", "sorting": "desc"},
        timeout=30,
    )
    response.raise_for_status()
    files = response.json().get("files") or []
    if not files:
        raise RuntimeError("KNMI levert nog geen Cy46-bestand")
    if name:
        # Alleen voor een proef: haal de gegevens van precies dit bestand op.
        begin = name.replace(".tar", "")[:-1]
        response = session.get(url, params={"maxKeys": 100, "startAfterFilename": begin}, timeout=30)
        response.raise_for_status()
        files = [f for f in response.json().get("files") or [] if f["filename"] == name]
        if not files:
            raise RuntimeError(f"Bestand niet gevonden bij KNMI: {name}")
    return files[0]


def run_datetime(filename: str) -> datetime:
    match = re.search(r"(20\d{8})", filename)
    if not match:
        raise RuntimeError(f"Geen runtijd in bestandsnaam: {filename}")
    return datetime.strptime(match.group(1), "%Y%m%d%H").replace(tzinfo=timezone.utc)


def download_archive(session: requests.Session, filename: str, target: Path) -> None:
    endpoint = (
        f"https://api.dataplatform.knmi.nl/open-data/v1/datasets/{DATASET}/"
        f"versions/{VERSION}/files/{filename}/url"
    )
    response = session.get(endpoint, timeout=30)
    response.raise_for_status()
    download_url = response.json()["temporaryDownloadUrl"]
    # De tijdelijke S3-link is al ondertekend; stuur de KNMI Authorization-header
    # daar niet nogmaals heen, want dat maakt de AWS-signature ongeldig.
    with requests.get(download_url, stream=True, timeout=600) as source, target.open("wb") as output:
        source.raise_for_status()
        for chunk in source.iter_content(chunk_size=1024 * 1024):
            if chunk:
                output.write(chunk)


def grib_files(directory: Path) -> list[Path]:
    found = sorted(
        path
        for path in directory.rglob("*")
        if path.is_file() and path.name.endswith(("_GB", ".grib", ".grib2"))
    )
    if [int(p.name.split("_")[-2]) for p in found] != list(range(0, 6100, 100)):
        raise RunAfgekeurd("Cy46: verwacht alle uurstappen +0 tot +60")
    if len(found) < 2:
        raise RuntimeError(f"Onvoldoende Cy46-tijdstappen: {len(found)}")
    return found


def empty_fields() -> dict[str, np.ndarray | None]:
    return {
        "temp": None,
        "cum": None,
        "regenrate": None,
        "hoog": None,
        "mid": None,
        "laag": None,
        "uw": None,
        "vw": None,
        "ug": None,
        "vg": None,
        "zicht": None,
        "rv": None,
        "druk": None,
        "dauwpunt": None,
        "wolkenbasis": None,
        "straling": None,
    }


def read_steps(files: list[Path]):
    series = {key: [] for key in empty_fields()}
    temp_profile = {level: [] for level in TEMP_LEVELS}
    wind_profile = {level: [] for level in WIND_LEVELS}
    lats = lons = None
    ni = nj = 0

    for path in files:
        fields = empty_fields()
        temps: dict[int, np.ndarray] = {}
        u_profile: dict[int, np.ndarray] = {}
        v_profile: dict[int, np.ndarray] = {}
        with path.open("rb") as handle:
            while True:
                gid = eccodes.codes_grib_new_from_file(handle)
                if gid is None:
                    break
                try:
                    short = eccodes.codes_get_string(gid, "shortName")
                    level = eccodes.codes_get_long(gid, "level")
                    level_type = eccodes.codes_get_string(gid, "typeOfLevel")
                    ni2 = eccodes.codes_get_long(gid, "Ni")
                    nj2 = eccodes.codes_get_long(gid, "Nj")
                    values = eccodes.codes_get_values(gid).reshape(nj2, ni2)

                    if short in ("2t", "t") and level_type == "heightAboveGround":
                        if level == 2:
                            fields["temp"] = values - 273.15
                        if level in TEMP_LEVELS:
                            temps[level] = values - 273.15
                    elif short == "2d":
                        fields["dauwpunt"] = values - 273.15
                    elif short == "2r":
                        fields["rv"] = values
                    elif short == "tp":
                        fields["cum"] = values
                    elif short == "rprate":
                        # kg m-2 s-1 is voor vloeibaar water gelijk aan mm/s.
                        # Bewaar als mm/u voor de gesimuleerde radar.
                        fields["regenrate"] = rain_rate_mm_h(values)
                    elif short == "hcc":
                        fields["hoog"] = values / 100.0
                    elif short == "mcc":
                        fields["mid"] = values / 100.0
                    elif short == "lcc":
                        fields["laag"] = values / 100.0
                    elif short in ("10u", "u") and level_type == "heightAboveGround":
                        if level == 10:
                            fields["uw"] = values
                        if level in WIND_LEVELS:
                            u_profile[level] = values
                    elif short in ("10v", "v") and level_type == "heightAboveGround":
                        if level == 10:
                            fields["vw"] = values
                        if level in WIND_LEVELS:
                            v_profile[level] = values
                    elif short == "max_10efg":
                        fields["ug"] = values
                    elif short == "max_10nfg":
                        fields["vg"] = values
                    elif short == "vis":
                        fields["zicht"] = values
                    elif short == "msl":
                        fields["druk"] = values
                    elif short == "cbh":
                        fields["wolkenbasis"] = values
                    elif short == "ssrd":
                        fields["straling"] = values

                    if lats is None:
                        lat1 = eccodes.codes_get_double(gid, "latitudeOfFirstGridPointInDegrees")
                        lat2 = eccodes.codes_get_double(gid, "latitudeOfLastGridPointInDegrees")
                        lon1 = eccodes.codes_get_double(gid, "longitudeOfFirstGridPointInDegrees")
                        lon2 = eccodes.codes_get_double(gid, "longitudeOfLastGridPointInDegrees")
                        lats = np.linspace(lat1, lat2, nj2)
                        lons = np.linspace(lon1, lon2, ni2)
                        ni, nj = ni2, nj2
                finally:
                    eccodes.codes_release(gid)

        required = ("temp", "cum", "regenrate", "hoog", "mid", "laag", "uw", "vw", "ug", "vg", "zicht", "rv", "druk", "dauwpunt")
        missing = [key for key in required if fields[key] is None]
        if missing:
            raise RunAfgekeurd(f"{path.name}: ontbrekende velden: {', '.join(missing)}")
        zero = np.zeros((nj, ni), dtype=np.float64)
        for key, value in fields.items():
            series[key].append(value if value is not None else zero)
        for level in TEMP_LEVELS:
            temp_profile[level].append(temps.get(level, zero))
        for level in WIND_LEVELS:
            u = u_profile.get(level, zero)
            v = v_profile.get(level, zero)
            wind_profile[level].append(np.hypot(u, v))

    assert lats is not None and lons is not None
    if lats[0] > lats[-1]:
        lats = lats[::-1]
        for key in series:
            series[key] = [value[::-1, :] for value in series[key]]
        for level in TEMP_LEVELS:
            temp_profile[level] = [value[::-1, :] for value in temp_profile[level]]
        for level in WIND_LEVELS:
            wind_profile[level] = [value[::-1, :] for value in wind_profile[level]]
    return lats, lons, series, temp_profile, wind_profile


def rain_report(rain: Neerslag, lat_idx, lon_idx) -> dict:
    """Uitkomst van de neerslagcontrole voor de metadata.

    De bytebestanden kennen geen code voor 'geen gegevens' en bevatten daar een 0.
    'ontbrekend' noemt per uur de cellen (rij * n_lon + kolom in het neerslagrooster)
    die een lezer leeg moet laten. De som sinds de start ontbreekt in zo'n cel vanaf
    het eerste genoemde uur. Zie neerslag_controle.lees_uur.
    """
    report = {"status": rain.status, "foute_cellen": rain.cellen,
              "foute_fractie": round(rain.fractie, 5), "foute_uren": rain.uren}
    if rain.status == "weg":
        report["melding"] = "Neerslag van deze run weggelaten: te veel fouten in het KNMI-bestand."
    elif rain.status == "deels":
        report["melding"] = "Neerslag ontbreekt in losse cellen door fouten in het KNMI-bestand."
        report["ontbrekend"] = ontbrekende_cellen([v[np.ix_(lat_idx, lon_idx)] for v in rain.uur])
    return report


def export(run: datetime, lats, lons, series, temp_profile, wind_profile) -> tuple[list[Path], Neerslag]:
    lon_min, lon_max, lat_min, lat_max = EXTENT
    lat_full = np.where((lats >= lat_min) & (lats <= lat_max))[0]
    lon_full = np.where((lons >= lon_min) & (lons <= lon_max))[0]
    lat_idx, lon_idx = lat_full[::2], lon_full[::2]
    n_lat, n_lon = len(lat_idx), len(lon_idx)
    n_steps = len(series["temp"]) - 1
    outputs: list[Path] = []

    def grid(indices_lat=lat_idx, indices_lon=lon_idx):
        return {
            "n_lat": len(indices_lat),
            "n_lon": len(indices_lon),
            "lat_min": float(lats[indices_lat[0]]),
            "lat_max": float(lats[indices_lat[-1]]),
            "lon_min": float(lons[indices_lon[0]]),
            "lon_max": float(lons[indices_lon[-1]]),
        }

    def crop(value, indices_lat=lat_idx, indices_lon=lon_idx):
        return np.nan_to_num(value[np.ix_(indices_lat, indices_lon)], nan=0).astype("<f4")

    def write_float(name: str, values, components: int = 1, indices_lat=lat_idx, indices_lon=lon_idx, kind: str = "data"):
        path = ROOT / f"{PREFIX}_{kind}_{name}.bin"
        with atomic(path) as handle:
            handle.write(struct.pack("<HHHH", len(indices_lat), len(indices_lon), len(values), components))
            handle.write(b"\x00" * 8)
            for value in values:
                items = (value,) if components == 1 else value
                for item in items:
                    handle.write(crop(item, indices_lat, indices_lon).tobytes())
        outputs.append(path)
        return path

    # Een fout in de neerslag mag de andere velden niet tegenhouden.
    rain = controleer(series["cum"])
    hourly_radiation = [
        np.maximum((series["straling"][idx] - series["straling"][idx - 1]) / 3600.0, 0)
        for idx in range(1, len(series["straling"]))
    ]

    precip_grid = grid(lat_full, lon_full)
    # q = round(waarde**(1/power)*scale); exponent staat als 'power' in de meta.
    # Zie harmonie_update.sh voor de reden dat de wortel met scale 16 onderaan
    # te grof was en bovenaan het halve bytebereik onbenut liet.
    def write_u8sqrt(name: str, values, scale: int, power: int = 2):
        path = ROOT / f"{PREFIX}_data_{name}.bin"
        with atomic(path) as handle:
            handle.write(struct.pack("<HHHH", len(lat_full), len(lon_full), len(values), 1))
            handle.write(bytes([1]) + b"\x00" * 7)
            for value in values:
                subset = np.nan_to_num(value[np.ix_(lat_full, lon_full)], nan=0)
                encoded = np.clip(np.rint(np.maximum(subset, 0) ** (1.0 / power) * scale), 0, 255).astype("u1")
                handle.write(encoded.tobytes())
        outputs.append(path)
        return path

    with_rain = rain.status != "weg"
    if with_rain:
        write_u8sqrt("neerslag", rain.uur, 50, 3)
    # De meta biedt dit bestand aan als 'radar' in dBZ, maar rprate levert een
    # regenintensiteit in mm/u. Die ging ongewijzigd de dBZ-kleurschaal in,
    # waardoor 30 mm/u als 30 dBZ werd geverfd en alles onder 4 mm/u onder de
    # laagste dBZ-klasse verdween: het radarpaneel van V46 bleef leeg. Nu
    # dezelfde Marshall-Palmer-omrekening als bij V43 en AROME.
    if with_rain:
        write_u8sqrt("regenrate", [rain_rate_to_dbz(r) for r in series["regenrate"][1:]], 3, 1)
        write_u8sqrt("cumul", rain.som, 32, 3)
    write_float("temp", series["temp"][1:])
    write_float("bewolking", list(zip(series["hoog"][1:], series["mid"][1:], series["laag"][1:])), 3)
    write_float("wind", list(zip(series["uw"][1:], series["vw"][1:])), 2)
    write_float("windstoten", list(zip(series["ug"][1:], series["vg"][1:])), 2)
    write_float("zicht", series["zicht"][1:])
    write_float("rv", series["rv"][1:])
    write_float("druk", series["druk"][1:])
    write_float("dauwpunt", series["dauwpunt"][1:])
    write_float("wolkenbasis", series["wolkenbasis"][1:])
    write_float("straling", hourly_radiation)
    # Volle modelresolutie (~2,5 km) voor de Weerkaart Europa-kaartbron. Naam
    # {PREFIX}_native_* valt buiten de harmonie46_data_*-upload naar R2.
    native = {
        "temp_hr": ("temp", series["temp"][1:], 1),
        "bewolking_hr": ("bewolking", list(zip(series["hoog"][1:], series["mid"][1:], series["laag"][1:])), 3),
        "wind_hr": ("wind", list(zip(series["uw"][1:], series["vw"][1:])), 2),
        "windstoten_hr": ("windstoten", list(zip(series["ug"][1:], series["vg"][1:])), 2),
        "zicht_hr": ("zicht", series["zicht"][1:], 1),
        "wolkenbasis_hr": ("wolkenbasis", series["wolkenbasis"][1:], 1),
    }
    for name, values, components in native.values():
        outputs.remove(write_float(name, values, components, lat_full, lon_full, kind="native"))

    profile_lat, profile_lon = lat_full[::3], lon_full[::3]
    profile_path = ROOT / f"{PREFIX}_data_profiel.bin"
    with atomic(profile_path) as handle:
        handle.write(struct.pack("<HHHH", len(profile_lat), len(profile_lon), n_steps, 10))
        handle.write(b"\x00" * 8)
        for step in range(1, len(series["temp"])):
            for level in TEMP_LEVELS:
                handle.write(crop(temp_profile[level][step], profile_lat, profile_lon).tobytes())
            for level in WIND_LEVELS:
                handle.write(crop(wind_profile[level][step], profile_lat, profile_lon).tobytes())
    outputs.append(profile_path)

    local_run = run.astimezone(LOCAL_TZ)
    weekdays = ("maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag", "zondag")
    run_label = weekdays[local_run.weekday()] + " " + local_run.strftime("%d.%m.%Y %H:%M LT")
    times = [
        (run + timedelta(hours=hour)).astimezone(LOCAL_TZ).strftime("%Y-%m-%dT%H:%M")
        for hour in range(1, n_steps + 1)
    ]
    base_grid = grid()
    params = {
        "neerslag": {"file": f"{PREFIX}_data_neerslag.bin", "components": 1, "label": "Uurlijkse neerslag (mm/u)", "dtype": "u8sqrt", "scale": 50, "power": 3, "grid": precip_grid},
        "radar": {"file": f"{PREFIX}_data_regenrate.bin", "components": 1, "label": "Radarproxy uit momentane regenintensiteit (dBZ)", "source_method": RADAR_METHOD, "source_parameter": "rprate", "source_units": "kg m-2 s-1", "zr_a": 200, "zr_b": 1.6, "dtype": "u8sqrt", "scale": 3, "power": 1, "grid": precip_grid},
        "cumul": {"file": f"{PREFIX}_data_cumul.bin", "components": 1, "label": "Cumulatieve neerslag (mm)", "dtype": "u8sqrt", "scale": 32, "power": 3, "grid": precip_grid},
        "temp": {"file": f"{PREFIX}_data_temp.bin", "components": 1, "label": "Temperatuur 2m (°C)"},
        "bewolking": {"file": f"{PREFIX}_data_bewolking.bin", "components": 3, "label": "Bewolking (hoog/midden/laag)"},
        "wind": {"file": f"{PREFIX}_data_wind.bin", "components": 2, "label": "Wind 10m (m/s)"},
        "windstoten": {"file": f"{PREFIX}_data_windstoten.bin", "components": 2, "label": "Windstoten 10m (m/s)"},
        "zicht": {"file": f"{PREFIX}_data_zicht.bin", "components": 1, "label": "Zicht (m)"},
        "rv": {"file": f"{PREFIX}_data_rv.bin", "components": 1, "label": "Relatieve vochtigheid (%)"},
        "druk": {"file": f"{PREFIX}_data_druk.bin", "components": 1, "label": "Luchtdruk (Pa)"},
        "dauwpunt": {"file": f"{PREFIX}_data_dauwpunt.bin", "components": 1, "label": "Dauwpunt 2m (°C)"},
        "wolkenbasis": {"file": f"{PREFIX}_data_wolkenbasis.bin", "components": 1, "label": "Wolkenbasis (m)"},
        "straling": {"file": f"{PREFIX}_data_straling.bin", "components": 1, "label": "Globale straling (W/m²)"},
        "profiel": {"file": f"{PREFIX}_data_profiel.bin", "components": 10, "label": "Temperatuur/windprofiel 2-300 m", "grid": grid(profile_lat, profile_lon), "levels": {"temperature_m": list(TEMP_LEVELS), "wind_speed_m": list(WIND_LEVELS)}},
    }
    if not with_rain:
        for key in ("neerslag", "radar", "cumul"):
            del params[key]
    for key, (name, _, components) in native.items():
        params[key] = {"file": f"{PREFIX}_native_{name}.bin", "components": components,
                       "label": params[key[:-3]]["label"] + " · volle modelresolutie", "grid": precip_grid}
    now = datetime.now(tz=LOCAL_TZ)
    meta = {
        "model": "HARMONIE V46",
        "cycle": 46,
        "experimental": True,
        "source": "KNMI Data Platform · HARMONIE Cy46 P1-feed",
        "run": run_label,
        "run_utc": run.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "bijgewerkt": now.strftime("%d-%m-%Y %H:%M"),
        "uren": n_steps,
        "tijden": times,
        "grid": base_grid,
        "parameters": params,
        "overlay": "harmonie_overlay.png",
        "neerslag_controle": rain_report(rain, lat_full, lon_full),
    }
    with atomic(META_FILE, "w") as handle:
        json.dump(meta, handle, ensure_ascii=False, indent=2)
    outputs.append(META_FILE)
    return outputs, rain


def use_directory(directory: Path) -> None:
    """Schrijf alle uitvoer naar deze map in plaats van naar de projectmap."""
    global ROOT, META_FILE
    directory.mkdir(parents=True, exist_ok=True)
    ROOT, META_FILE = directory.resolve(), directory.resolve() / f"{PREFIX}_canvas_meta.json"


def process(session: requests.Session, source: dict, run: datetime, timeseries: bool) -> tuple[list[Path], Neerslag]:
    filename = source["filename"]
    with tempfile.TemporaryDirectory(prefix="harmonie46_") as name:
        directory = Path(name)
        archive = directory / filename
        download_archive(session, filename, archive)
        size = archive.stat().st_size
        print(f"Archief: {size / 1024 / 1024:.0f} MB")
        if size != source["size"]:
            # Afgebroken download: geen oordeel over de run, volgende keer opnieuw.
            raise RuntimeError(f"Download onvolledig: {size} van {source['size']} bytes")
        try:
            with tarfile.open(archive, "r") as tar:
                tar.extractall(directory, filter="data")
        except tarfile.TarError as exc:
            raise RunAfgekeurd(f"Archief is beschadigd: {exc}") from exc
        archive.unlink()
        files = grib_files(directory)
        print(f"GRIB2-tijdstappen: {len(files)}")
        try:
            lats, lons, series, temp_profile, wind_profile = read_steps(files)
            outputs, rain = export(run, lats, lons, series, temp_profile, wind_profile)
        except (ValueError, eccodes.CodesInternalError) as exc:
            raise RunAfgekeurd(f"{type(exc).__name__}: {exc}") from exc
        if timeseries:
            # Modeltijdseries: puntopslag uit dezelfde uitgepakte GRIB2-bestanden (geen tweede download).
            # Fouten hier raken de kaartpublicatie niet.
            try:
                import subprocess
                subprocess.run(['/usr/local/bin/python3', '-m', 'tijdseries.harmonie', '--cycle', '46', '--grib-dir', str(directory), '--publish'],
                               cwd='/Users/aldus/KNMI_Project', check=True, timeout=900)
            except Exception as exc:  # noqa: BLE001
                print(f'[waarschuwing] modeltijdseries HARMONIE 46 mislukt: {exc}')
    return outputs, rain


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--proef", type=Path, help="schrijf alles naar deze map; geen modeltijdseries")
    parser.add_argument("--bestand", help="verwerk dit KNMI-bestand (alleen met --proef)")
    args = parser.parse_args()
    if args.bestand and not args.proef:
        parser.error("--bestand kan alleen samen met --proef")
    if args.proef:
        use_directory(args.proef)
    records = Administratie(ROOT, PREFIX)
    session = requests.Session()
    session.headers.update({"Authorization": api_key()})
    source = latest_file(session, args.bestand)
    filename = source["filename"]
    run = run_datetime(filename)
    label = run.strftime("%Y-%m-%dT%HZ")
    if not args.force:
        if META_FILE.exists():
            old = json.loads(META_FILE.read_text(encoding="utf-8"))
            method = old.get("parameters", {}).get("radar", {}).get("source_method")
            without_rain = old.get("neerslag_controle", {}).get("status") == "weg"
            if old.get("run_utc") == run.strftime("%Y-%m-%dT%H:%M:%SZ") and (method == RADAR_METHOD or without_rain):
                print(f"HARMONIE 46 {old['run_utc']} is al verwerkt")
                return 10
        reason = records.reden(source)
        if reason:
            print(f"HARMONIE 46 {label} is eerder afgekeurd en wordt niet opnieuw opgehaald: {reason}")
            return 10

    print(f"HARMONIE 46 downloaden: {filename}")
    try:
        outputs, rain = process(session, source, run, timeseries=not args.proef)
    except RunAfgekeurd as exc:
        records.keur_af(source, str(exc))
        records.log(label, "AFGEKEURD", str(exc))
        print(f"HARMONIE 46 {label} afgekeurd: {exc}")
        return 1
    except Exception as exc:
        records.log(label, "MISLUKT, wordt opnieuw geprobeerd", f"{type(exc).__name__}: {exc}")
        raise
    detail = "" if rain.status == "goed" else f"{rain.cellen} foute cellen ({rain.fractie:.2%}), uren {rain.uren}"
    records.log(label, {"goed": "goed", "deels": "neerslag deels leeg", "weg": "zonder neerslag"}[rain.status], detail)
    print(f"HARMONIE 46 klaar: {run:%Y-%m-%d %HZ}, {len(outputs)} bestanden, neerslag {rain.status} {detail}".rstrip())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
