"""Publiceer echte ECMWF IFS-ENS-reeksen per Nederlands 0,25°-roosterpunt."""

from datetime import datetime, timezone
import gzip
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile

import numpy as np

MANIFEST = "pluimstudio-nl-runs.json"
QUEUE = "pluimstudio-grid-queue"
CELLS = tuple((y, x) for y in range(203, 216) for x in range(13, 30))
CORE = ("temperature_2m", "wind_speed_10m", "precipitation", "cloud_cover", "wind_direction_10m")
FIELDS = (*CORE, "wind_gusts_10m", "snowfall", "cape", "temperature_850hPa", "temperature_500hPa",
          "pressure_msl", "snow_depth", "dew_point_2m", "relative_humidity_2m",
          "temperature_interval_min", "temperature_interval_max")
R2 = "r2:weerlab-data/"


def sample_grid(stations):
    """Herbruik de landelijke punten die de directe verwerking al bemonstert."""
    points = list(stations)
    indices = {(station.lat, station.lon): i for i, station in enumerate(points)}
    group_indices = []
    station_type = type(points[0])
    for y, x in CELLS:
        lat, lon = y / 4, x / 4
        existing = indices.get((lat, lon))
        if existing is None:
            existing = len(points)
            slug = f"ifs025_{y}_{x}"
            points.append(station_type(slug, slug, lat, lon))
        group_indices.append(existing)
    return points, group_indices


def iso(value):
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def queue_grid(state, run, steps, fields, points):
    """Schrijf een immutabele taak nadat de complete modelrun is verwerkt."""
    if not points or not set(CORE).issubset(fields):
        return
    hours = 360 if run.hour in (0, 12) else 144
    if run.hour not in (0, 6, 12, 18) or steps[0] != 0 or steps[-1] != hours:
        raise ValueError("Voor het landelijke archief is een volledige ECMWF-cyclus nodig")
    output = Path(state) / QUEUE
    output.mkdir(parents=True, exist_ok=True)
    token = run.strftime("%Y%m%dT%H")
    arrays = {field: np.asarray(fields[field][:, points, :], dtype=np.float32)
              for field in FIELDS if field in fields}
    if any(matrix.shape != (51, len(CELLS), len(steps)) or not np.isfinite(matrix).all()
           for matrix in arrays.values()):
        raise ValueError("Onvolledig landelijk ECMWF-rooster")
    with tempfile.TemporaryDirectory(dir=output) as scratch:
        scratch = Path(scratch)
        sample = scratch / "run.npz"
        np.savez_compressed(sample, **arrays)
        digest = hashlib.sha256(sample.read_bytes()).hexdigest()
        data_file = output / f"{token}-{digest}.npz"
        stamp = int(run.timestamp() * 1000)
        meta = dict(run=iso(run), token=token, hours=hours, digest=digest, fields=list(arrays),
                    times_ms=[stamp + int(step) * 3600000 for step in steps])
        pending = scratch / "run.json"
        pending.write_text(json.dumps(meta, separators=(",", ":")))
        os.replace(sample, data_file)
        os.replace(pending, data_file.with_suffix(".json"))


def upload(command, src, dest, cache, *, gzip_encoded=False):
    args = ["/opt/homebrew/bin/rclone", command, str(src), R2 + dest,
            "--transfers", "4", "--header-upload", "Cache-Control: " + cache,
            "--header-upload", "Content-Type: application/json"]
    if gzip_encoded:
        args += ["--header-upload", "Content-Encoding: gzip"]
    subprocess.run(args, check=True, timeout=900)


def drain_grid(repo, state, publish=True):
    """Publiceer roosterbestanden vóór het manifest, zodat de browser alleen complete runs ziet."""
    repo, state = Path(repo), Path(state)
    queue = state / QUEUE
    target = repo / MANIFEST
    manifest = json.loads(target.read_text()) if target.exists() else {"schema": 1, "runs": []}
    for task in sorted(queue.glob("*.json"), reverse=True):
        entry = json.loads(task.read_text())
        sample = task.with_suffix(".npz")
        if hashlib.sha256(sample.read_bytes()).hexdigest() != entry["digest"]:
            raise ValueError("Beschadigde landelijke ECMWF-wachtrij")
        path = f"pluimstudio-nl/{entry['token']}/{entry['digest']}"
        item = {key: entry[key] for key in ("run", "hours", "fields")}
        item["path"] = path
        others = [r for r in manifest["runs"] if r["run"] != item["run"]]
        runs = sorted([item, *others], key=lambda r: r["run"], reverse=True)[:8]
        if item in runs and item not in manifest["runs"]:
            manifest = {"schema": 1, "updated": iso(datetime.now(timezone.utc)), "runs": runs}
            with tempfile.TemporaryDirectory(dir=state) as scratch:
                folder = Path(scratch) / "grid"
                folder.mkdir()
                with np.load(sample, allow_pickle=False) as store:
                    matrices = {field: store[field] for field in entry["fields"]}
                for index, (y, x) in enumerate(CELLS):
                    data = dict(schema=1, run=entry["run"], times_ms=entry["times_ms"],
                                latitude=y/4, longitude=x/4,
                                members={f: np.round(a[:, index, :].astype(float), 4).tolist()
                                         for f, a in matrices.items()})
                    content = json.dumps(data, separators=(",", ":"), allow_nan=False).encode()
                    (folder / f"{y}_{x}.json").write_bytes(gzip.compress(content, compresslevel=5, mtime=0))
                tmp_manifest = Path(scratch) / MANIFEST
                tmp_manifest.write_text(json.dumps(manifest, separators=(",", ":")))
                if publish:
                    upload("copy", folder, path, "public, max-age=86400, immutable", gzip_encoded=True)
                    upload("copyto", tmp_manifest, MANIFEST, "public, max-age=60")
                temporary = target.with_suffix(".tmp")
                temporary.write_bytes(tmp_manifest.read_bytes())
                os.replace(temporary, target)
        if publish:
            task.unlink()
            sample.unlink()
