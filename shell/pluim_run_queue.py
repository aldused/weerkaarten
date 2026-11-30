"""Choose the newest due ENS cycle, then catch up missing cycles from the past day."""
import argparse
import json
import sys
import subprocess
from datetime import datetime, timedelta, timezone
from pathlib import Path


def choose_run(now, archive, published, grid_ready=None):
    due = now - timedelta(hours=6, minutes=30)
    latest = due.replace(hour=due.hour // 6 * 6, minute=0, second=0, microsecond=0)
    candidates = [latest - timedelta(hours=6 * i) for i in range(4)]
    floor = published.get('run', '')
    complete = {r['run'] for r in archive.get('runs', [])
                if r.get('complete') is True and r.get('station_count') == 39
                and r.get('member_count', 51) == 51 and r['run'] <= floor}
    stamp = lambda d: d.strftime('%Y-%m-%dT%H:00:00Z')
    if stamp(latest) not in complete:
        selected = latest
    else:
        incomplete_station = next((d for d in reversed(candidates) if stamp(d) not in complete), None)
        incomplete_grid = next((d for d in reversed(candidates)
                                if grid_ready is not None and stamp(d) < floor and stamp(d) not in grid_ready), None)
        selected = incomplete_station or incomplete_grid or latest
    return selected, bool(floor and stamp(selected) < floor)


def grid_ready(state, manifest):
    ready = set()
    for path in [manifest, *state.glob("*.json")]:
        if not path.is_file():
            continue
        try:
            data = json.loads(path.read_text())
            if path == manifest:
                ready.update(r["run"] for r in data.get("runs", []))
            elif path.with_suffix(".npz").is_file():
                ready.add(data["run"])
        except (OSError, ValueError, TypeError, KeyError):
            continue
    return ready


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--published-state', type=Path, required=True)
    parser.add_argument('--archive-url', default='https://data.weerlab.nl/pluim_archive_meta.json')
    args = parser.parse_args()
    response = subprocess.run(['/usr/bin/curl', '--fail', '--silent', '--show-error',
        '--connect-timeout', '10', '--max-time', '30', '-H', 'Cache-Control: no-cache',
        args.archive_url], check=True, capture_output=True, text=True)
    archive = json.loads(response.stdout)
    if archive.get('complete') is not True or archive.get('station_count') != 39:
        raise RuntimeError('Cannot choose recovery run from invalid published archive')
    manifest = Path(__file__).resolve().parents[1] / "pluimstudio-nl-runs.json"
    pending = Path("/Volumes/WEERLAB/Modeldata/ECMWF/pluimen/top3/pluimstudio-grid-queue")
    ready = grid_ready(pending, manifest) if Path("/Volumes/WEERLAB").is_mount() else None
    selected, archive_only = choose_run(datetime.now(timezone.utc), archive, json.loads(args.published_state.read_text()), ready)
    print(selected.strftime('%Y%m%d'), selected.hour, int(archive_only))
    print(f'ENS queue: {selected.isoformat()} archive_only={archive_only}', file=sys.stderr)

if __name__ == '__main__':
    main()
