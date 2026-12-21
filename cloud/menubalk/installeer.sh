#!/bin/bash
# Installeert de menubalk-app "Weerlab Vakantie" op deze Mac (Mac Studio of MacBook).
# Start automatisch bij het inloggen. Verwijderen: bash installeer.sh --verwijder
set -euo pipefail
HIER="$(cd "$(dirname "$0")" && pwd)"
LABEL=nl.aldus.vakantie-menubalk          # bewust níet nl.edaldus.*: vakantie.sh zet die taken uit
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
DOMEIN="gui/$(id -u)"

if [[ "${1:-}" == "--verwijder" ]]; then
  launchctl bootout "$DOMEIN/$LABEL" 2>/dev/null || true
  rm -f "$PLIST"; echo "Menubalk-app verwijderd."; exit 0
fi

PY=""
for p in /usr/local/bin/python3 /opt/homebrew/bin/python3 "$(command -v python3 || true)"; do
  [[ -n "$p" && -x "$p" ]] && { PY="$p"; break; }
done
[[ -n "$PY" ]] || { echo "Geen python3 gevonden."; exit 1; }
"$PY" -c 'import rumps' 2>/dev/null || "$PY" -m pip install --user rumps
command -v hcloud >/dev/null || echo "Let op: hcloud ontbreekt nog (brew install hcloud). Zonder hcloud toont de app 'status onbekend'."

mkdir -p "$HOME/Library/LaunchAgents" "$HOME/.weerlab-cloud"
cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>$PY</string><string>$HIER/weerlab_vakantie.py</string></array>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string></dict>
  <key>RunAtLoad</key><true/>
  <key>LimitLoadToSessionType</key><string>Aqua</string>
  <key>StandardOutPath</key><string>$HOME/.weerlab-cloud/menubalk.log</string>
  <key>StandardErrorPath</key><string>$HOME/.weerlab-cloud/menubalk.log</string>
</dict></plist>
PL
launchctl bootout "$DOMEIN/$LABEL" 2>/dev/null || true
launchctl bootstrap "$DOMEIN" "$PLIST"
echo "Klaar: kijk rechtsboven in de menubalk naar ☁︎."
