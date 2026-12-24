#!/bin/bash
# Kansenpluim: haal de nieuwste complete ECMWF-ENS 00/12-run op (temperatuur, neerslag, zon
# per gridcel boven NL) en publiceer naar R2 (data.weerlab.nl/kansenpluim/).
#
# launchd nl.edaldus.kansenpluim draait dit elke 30 min; zonder nieuwe run doet het niets.
# Volgorde op R2: eerst de onveranderlijke runmap, pas daarna current.json -> nooit een halve run live.

set -eo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
ulimit -n 4096 2>/dev/null || true   # launchd geeft maar 256 fd's

REPO_DIR="/Users/aldus/KNMI_Project/weerlab"
APP_DIR="$REPO_DIR/kansenpluim"
DATA_DIR="$APP_DIR/data"
PY="/usr/local/bin/python3"
RCLONE="/opt/homebrew/bin/rclone"
REMOTE="r2:weerlab-data/kansenpluim"
LOG="/Users/aldus/KNMI_Project/logs/kansenpluim.log"
LOCK_DIR="/tmp/nl.edaldus.kansenpluim.lock"
KEEP_R2=4
KEEP_LOCAL=2

if [[ -f "$LOG" ]] && (( $(stat -f%z "$LOG" 2>/dev/null || echo 0) > 5242880 )); then mv -f "$LOG" "$LOG.1"; fi
exec >> "$LOG" 2>&1
ts() { date -u +%FT%TZ; }

if ! mkdir "$LOCK_DIR" 2>/dev/null; then
  pid=$(cat "$LOCK_DIR/pid" 2>/dev/null || true)
  if [[ "$pid" =~ ^[0-9]+$ ]] && kill -0 "$pid" 2>/dev/null; then exit 0; fi
  rm -rf "$LOCK_DIR"; mkdir "$LOCK_DIR"
fi
echo $$ > "$LOCK_DIR/pid"
trap 'rm -rf "$LOCK_DIR"' EXIT

cd "$APP_DIR"
latest=$("$PY" fetch.py --check 2>/dev/null) || { echo "[$(ts)] nog geen complete run"; exit 0; }
published=$("$RCLONE" cat "$REMOTE/current.json" 2>/dev/null | "$PY" -c 'import json,sys; print(json.load(sys.stdin)["folder"])' 2>/dev/null || echo "")
if [[ "$latest" == "$published" ]]; then exit 0; fi
echo "[$(ts)] nieuwe run $latest (gepubliceerd: ${published:-geen})"

if [[ ! -f "$DATA_DIR/$latest/index.json" ]]; then
  "$PY" fetch.py --date "${latest:0:8}" --time "${latest:8:2}"
fi
[[ -f "$DATA_DIR/$latest/index.json" ]] || { echo "[$(ts)] FOUT: geen index voor $latest"; exit 1; }

"$RCLONE" copy "$DATA_DIR/$latest" "$REMOTE/$latest" --transfers 16 --no-traverse \
  --header-upload "Cache-Control: public, max-age=31536000, immutable"
"$PY" - "$DATA_DIR/$latest" <<'CHECK'
import json, subprocess, sys
from pathlib import Path
d = Path(sys.argv[1]); idx = json.loads((d / "index.json").read_text())
remote = set(subprocess.check_output(["/opt/homebrew/bin/rclone", "lsf", f"r2:weerlab-data/kansenpluim/{d.name}/cel"], text=True).split())
missing = [c for c in idx["cells"] if f"{c}.json" not in remote]
if missing:
    sys.exit(f"R2 mist {len(missing)} cellen, current.json niet bijgewerkt")
CHECK
"$RCLONE" copyto "$DATA_DIR/current.json" "$REMOTE/current.json" --header-upload "Cache-Control: no-cache"
echo "[$(ts)] gepubliceerd $latest"

# Opruimen: oudste runs op R2 en lokaal.
"$RCLONE" lsf "$REMOTE" --dirs-only | tr -d '/' | grep -E '^[0-9]{10}(-v[0-9]+)?$' | sort -r | tail -n +$((KEEP_R2 + 1)) | while read -r old; do
  "$RCLONE" purge "$REMOTE/$old" && echo "[$(ts)] R2 opgeruimd $old"
done || true
ls -1 "$DATA_DIR" | grep -E '^[0-9]{10}(-v[0-9]+)?$' | sort -r | tail -n +$((KEEP_LOCAL + 1)) | while read -r old; do
  rm -rf "${DATA_DIR:?}/$old"
done || true
