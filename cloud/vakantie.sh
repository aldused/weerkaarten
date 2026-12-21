#!/bin/bash
# vakantie.sh — Weerlab tijdelijk laten draaien op een Hetzner-server terwijl de Mac Studio uit staat.
#
# Draai dit op de Mac Studio (of de MacBook voor `status` en `ssh`).
#
#   vakantie.sh bouw     EENMALIG: server inrichten, alles kopiëren, bewaren als snapshot, server weg
#   vakantie.sh aan      vóór vertrek: server starten, laatste stand kopiëren, Mac-taken uit, server-taken aan
#   vakantie.sh uit      na terugkomst: server-taken uit, nieuwe data terug naar de Mac, Mac-taken aan, server weg
#   vakantie.sh status   draait de server, en hoe gaat het met de taken
#   vakantie.sh herstart TAAK   één taak op de server opnieuw starten
#   vakantie.sh ssh      inloggen op de server (daar: `weerlab status`, `weerlab log radar`, ...)
#
# Nodig op de Mac (eenmalig): `brew install hcloud` en een Hetzner API-token:
#   hcloud context create weerlab     (plak het token uit Hetzner Console > Security > API tokens)
# Instellingen staan in ~/.weerlab-cloud/instellingen (wordt bij de eerste keer aangemaakt).
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
CONF_DIR="$HOME/.weerlab-cloud"
CONF="$CONF_DIR/instellingen"
mkdir -p "$CONF_DIR"; chmod 700 "$CONF_DIR"
if [[ ! -f "$CONF" ]]; then
  cat > "$CONF" <<EOF
# Instellingen voor vakantie.sh
SERVER_NAAM=weerlab
SERVER_TYPE=cx53          # cx53 (16 kernen, 32 GB). Niet leverbaar? cax41 (ARM) of cpx62.
LOCATIE=fsn1              # fsn1/nbg1 = Duitsland, hel1 = Finland
HOOFD_MAC="$(scutil --get ComputerName 2>/dev/null || hostname)"   # alleen deze Mac mag aan/uit zetten
SSH_SLEUTEL=$(whoami)-mac # naam van je SSH-sleutel in Hetzner (wordt aangemaakt als hij er niet is)
NTFY_TOPIC=weerlab-$(LC_ALL=C tr -dc a-z0-9 </dev/urandom | head -c 20)   # abonneer hierop in de ntfy-app
EOF
  echo "Instellingen aangemaakt in $CONF — controleer ze en draai de opdracht opnieuw."
  exit 0
fi
# shellcheck disable=SC1090
source "$CONF"
UIDN=$(id -u)
PY=/usr/local/bin/python3; [[ -x "$PY" ]] || PY=python3
# macOS levert een oude rsync mee; die van Homebrew kan meer (brew install rsync).
RSYNC=rsync; for r in /opt/homebrew/bin/rsync /usr/local/bin/rsync; do [[ -x "$r" ]] && { RSYNC="$r"; break; }; done
PREFIX_RE='^nl\.(edaldus|weerlab)\.'
MAC_TAKEN="$CONF_DIR/mac-taken.txt"

log() { printf '\n\033[1m== %s\033[0m\n' "$*"; }
die() { printf '\n\033[31mFOUT: %s\033[0m\n' "$*" >&2; exit 1; }
need() { command -v "$1" >/dev/null || die "$1 ontbreekt. Installeer met: brew install $2"; }

server_ip() { hcloud server ip "$SERVER_NAAM" 2>/dev/null || true; }
SSH_OPTS=(-o StrictHostKeyChecking=accept-new -o ServerAliveInterval=30 -o UserKnownHostsFile="$CONF_DIR/known_hosts")
on() { ssh "${SSH_OPTS[@]}" "aldus@$(server_ip)" "$@"; }
on_root() { ssh "${SSH_OPTS[@]}" "root@$(server_ip)" "$@"; }

# Wat er van de Mac naar de server gaat (paden ten opzichte van je thuismap).
MAPPEN=(
  "KNMI_Project"
  "Library/Application Support/weerlab"
  "Documents/ChatGPT/Meteobewaking"
  "Documents/ChatGPT/Weerlab"
  "Documents/EdAldus/work/meteobewaking-voorwoord"
)
LOSSE_BESTANDEN=(
  ".config/rclone/rclone.conf" ".config/weerlab" ".open_meteo_key" ".x_api_keys.json" ".netrc"
  ".local/share/cartopy" ".zshrc" ".gitconfig"
)
# Grote caches en Mac-programma's: niet nodig, worden op de server opnieuw opgebouwd.
UITSLUITEN=(
  --exclude=.DS_Store --exclude=__pycache__ --exclude='*.pyc' --exclude=node_modules
  --exclude=/KNMI_Project/grib_cache --exclude=/KNMI_Project/modelplaten_cache --exclude=/KNMI_Project/tmp
  --exclude=/KNMI_Project/backups --exclude=/KNMI_Project/git-archives --exclude=/KNMI_Project/.claude
  --exclude=/KNMI_Project/artifacts --exclude='/KNMI_Project/Claude outputs'
  --exclude=/KNMI_Project/MeteobewakingWin --exclude=/KNMI_Project/WeatherProMac
  --exclude='*.lock' --exclude='.*.lock'
)

stuur_naar_server() {
  log "Bestanden naar de server kopiëren (eerste keer duurt lang, daarna alleen wijzigingen)"
  local ip; ip=$(server_ip)
  cd "$HOME"
  for m in "${MAPPEN[@]}"; do
    [[ -e "$m" ]] || { echo "  (overgeslagen, bestaat niet: $m)"; continue; }
    echo "  $m"
    "$RSYNC" -az --relative --delete "${UITSLUITEN[@]}" -e "ssh ${SSH_OPTS[*]}" "./$m/" "aldus@$ip:/home/aldus/"
  done
  for f in "${LOSSE_BESTANDEN[@]}"; do
    [[ -e "$f" ]] && "$RSYNC" -az --relative -e "ssh ${SSH_OPTS[*]}" "./$f" "aldus@$ip:/home/aldus/"
  done
  # Geheimen uit ~/.zshrc (export KNMI_API_KEY=... e.d.) + meldingen-onderwerp naar /etc/weerlab/secrets.env
  { grep -hE '^\s*export\s+(KNMI|TWILIO|SMTP|R2|AWS|CLOUDFLARE|CF|OPEN_METEO|X)_[A-Z0-9_]*=' "$HOME/.zshrc" "$HOME/.zprofile" 2>/dev/null \
      | sed -E 's/^\s*export\s+//'; echo "NTFY_TOPIC=$NTFY_TOPIC"; } \
    | on_root 'umask 027; cat > /etc/weerlab/secrets.env; chgrp aldus /etc/weerlab/secrets.env'
  # Op de Mac is 'weerlab' gelijk aan 'Weerlab' (hoofdletterongevoelig); op Linux niet.
  on 'cd "$HOME/Library/Application Support" && [[ -e weerlab && ! -e Weerlab ]] && ln -s weerlab Weerlab || true'
  on '[[ -f "$HOME/Documents/ChatGPT/Meteobewaking/package.json" ]] && cd "$HOME/Documents/ChatGPT/Meteobewaking" && npm ci --omit=dev --silent || true'
}

taken_naar_server() {
  log "Mac-taken omzetten naar server-taken"
  local tmp; tmp=$(mktemp -d)
  "$PY" "$HERE/launchd_naar_systemd.py" --in "$HOME/Library/LaunchAgents" --out "$tmp/units"
  # oude taken eerst weg, zodat een op de Mac verwijderde taak ook op de server verdwijnt
  on_root 'systemctl disable --now "weerlab-*.timer" "weerlab-*.service" >/dev/null 2>&1; rm -f /etc/systemd/system/weerlab-*.service /etc/systemd/system/weerlab-*.timer /etc/systemd/system/weerlab.target' || true
  "$RSYNC" -a -e "ssh ${SSH_OPTS[*]}" "$tmp/units/" "root@$(server_ip):/etc/systemd/system/"
  on_root 'systemctl daemon-reload && systemctl enable $(cd /etc/systemd/system && ls weerlab-*.timer; grep -l "^WantedBy=weerlab.target" weerlab-*.service) >/dev/null'
  rm -rf "$tmp"
}

mac_taken_uit() {
  log "Taken op de Mac uitzetten (blijven uit, ook na herstart)"
  : > "$MAC_TAKEN"
  for p in "$HOME"/Library/LaunchAgents/*.plist; do
    label=$(/usr/libexec/PlistBuddy -c 'Print :Label' "$p" 2>/dev/null || true)
    [[ "$label" =~ $PREFIX_RE ]] || continue
    launchctl print "gui/$UIDN/$label" >/dev/null 2>&1 || continue   # stond niet aan
    echo "$label $p" >> "$MAC_TAKEN"
    launchctl bootout "gui/$UIDN/$label" 2>/dev/null || true
    launchctl disable "gui/$UIDN/$label"
  done
  echo "  $(wc -l < "$MAC_TAKEN" | tr -d ' ') taken uitgezet (lijst: $MAC_TAKEN)"
}

mac_taken_aan() {
  log "Taken op de Mac weer aanzetten"
  [[ -f "$MAC_TAKEN" ]] || die "geen lijst met Mac-taken gevonden ($MAC_TAKEN)"
  while read -r label p; do
    launchctl enable "gui/$UIDN/$label"
    launchctl bootstrap "gui/$UIDN" "$p" 2>/dev/null || true
  done < "$MAC_TAKEN"
  echo "  $(wc -l < "$MAC_TAKEN" | tr -d ' ') taken weer aan"
}

haal_terug() {
  log "Nieuwe data van de server terug naar de Mac"
  local ip; ip=$(server_ip)
  cd "$HOME"
  # 1. weerlab: wat de server naar GitHub pushte, haal je met git op
  git -C KNMI_Project/weerlab pull --ff-only || echo "  Let op: git pull in weerlab lukte niet; los dit handmatig op."
  # 2. weerlab: bestanden die niet in git staan (archieven, caches met waarde)
  on 'cd ~/KNMI_Project/weerlab && git ls-files --others' > "$CONF_DIR/weerlab-extra.txt"
  "$RSYNC" -az --files-from="$CONF_DIR/weerlab-extra.txt" "${UITSLUITEN[@]}" -e "ssh ${SSH_OPTS[*]}" \
    "aldus@$ip:/home/aldus/KNMI_Project/weerlab/" "KNMI_Project/weerlab/"
  # 3. de rest: zonder --delete, er verdwijnt op de Mac dus nooit iets
  for m in "${MAPPEN[@]}"; do
    echo "  $m"
    "$RSYNC" -az --relative "${UITSLUITEN[@]}" --exclude=/KNMI_Project/weerlab -e "ssh ${SSH_OPTS[*]}" \
      "aldus@$ip:/home/aldus/./$m/" "$HOME/"
  done
}

wacht_op_ssh() {
  local user="${1:-root}"
  for _ in $(seq 1 60); do
    ssh "${SSH_OPTS[@]}" -o ConnectTimeout=5 "$user@$(server_ip)" true 2>/dev/null && return 0
    sleep 5
  done
  die "server niet bereikbaar via SSH"
}

zorg_voor_basis() {
  hcloud ssh-key describe "$SSH_SLEUTEL" >/dev/null 2>&1 || {
    local pub; pub=$(ls "$HOME"/.ssh/id_ed25519.pub "$HOME"/.ssh/id_rsa.pub 2>/dev/null | head -1)
    [[ -n "$pub" ]] || die "geen SSH-sleutel in ~/.ssh; maak er een met: ssh-keygen -t ed25519"
    hcloud ssh-key create --name "$SSH_SLEUTEL" --public-key-from-file "$pub"
  }
  hcloud firewall describe weerlab >/dev/null 2>&1 || {
    hcloud firewall create --name weerlab
    hcloud firewall add-rule weerlab --direction in --protocol tcp --port 22 \
      --source-ips 0.0.0.0/0 --source-ips ::/0 --description "alleen SSH"
  }
}

snapshot_id() { hcloud image list --type snapshot --selector weerlab=basis -o noheader -o columns=id | head -1; }

maak_server() {   # $1 = image (ubuntu-24.04 of snapshot-id)
  if hcloud server describe "$SERVER_NAAM" >/dev/null 2>&1; then echo "Server $SERVER_NAAM bestaat al."; return; fi
  log "Server $SERVER_NAAM ($SERVER_TYPE, $LOCATIE) aanmaken"
  hcloud server create --name "$SERVER_NAAM" --type "$SERVER_TYPE" --location "$LOCATIE" \
    --image "$1" --ssh-key "$SSH_SLEUTEL" --firewall weerlab --label weerlab=vakantie \
    || die "aanmaken mislukt. Is $SERVER_TYPE leverbaar? Kies een ander SERVER_TYPE in $CONF."
  ssh-keygen -R "$(server_ip)" -f "$CONF_DIR/known_hosts" >/dev/null 2>&1 || true
  wacht_op_ssh root
}

bewaar_snapshot() {
  log "Server bewaren als snapshot (kost ca. € 0,014 per GB per maand)"
  on_root 'systemctl stop weerlab.target "weerlab-*.timer" "weerlab-*.service" 2>/dev/null; sync' || true
  local oud; oud=$(snapshot_id || true)
  hcloud server shutdown "$SERVER_NAAM" || true
  for _ in $(seq 1 24); do
    [[ "$(hcloud server describe "$SERVER_NAAM" -o format='{{.Status}}')" == off ]] && break; sleep 5
  done
  hcloud server poweroff "$SERVER_NAAM" >/dev/null 2>&1 || true
  hcloud server create-image --type snapshot --description "weerlab-basis $(date +%F)" --label weerlab=basis "$SERVER_NAAM"
  [[ -n "$oud" ]] && hcloud image delete "$oud" && echo "  oude snapshot $oud verwijderd"
}

verwijder_server() {
  log "Server verwijderen (snapshot blijft bewaard)"
  hcloud server delete "$SERVER_NAAM"
}

need hcloud hcloud
hoofdmac_check() {
  local hier; hier=$(scutil --get ComputerName 2>/dev/null || hostname)
  [[ -z "${HOOFD_MAC:-}" || "$hier" == "$HOOFD_MAC" ]] || die "'$1' mag alleen op $HOOFD_MAC (dit is $hier): daar draaien de Mac-taken."
}
case "${1:-}" in bouw|aan|uit) hoofdmac_check "$1" ;; esac
case "${1:-}" in
  bouw)
    zorg_voor_basis
    maak_server ubuntu-24.04
    log "Software installeren (duurt 10 à 20 minuten)"
    "$PY" -m pip freeze > "$HERE/requirements-mac.txt"
    cp "$HOME/.gitconfig" "$HERE/gitconfig" 2>/dev/null || true
    "$RSYNC" -a --delete --exclude=tests -e "ssh ${SSH_OPTS[*]}" "$HERE/" "root@$(server_ip):/root/weerlab-cloud/"
    on_root 'bash /root/weerlab-cloud/server_install.sh' | tee "$CONF_DIR/installatie.log"
    rm -f "$HERE/requirements-mac.txt" "$HERE/gitconfig"
    stuur_naar_server
    taken_naar_server
    echo
    echo "Zet nu de sleutel hierboven ('Publieke sleutel voor GitHub') als deploy key met schrijfrechten op"
    echo "https://github.com/aldused/weerkaarten/settings/keys  en druk daarna op Enter."
    read -r _
    on 'cd ~/KNMI_Project/weerlab && git fetch -q origin && echo "GitHub-toegang werkt."' || die "GitHub-toegang werkt nog niet"
    bewaar_snapshot
    verwijder_server
    log "Klaar. Gebruik 'vakantie.sh aan' vóór vertrek."
    ;;
  aan)
    id=$(snapshot_id); [[ -n "$id" ]] || die "nog geen snapshot; draai eerst: vakantie.sh bouw"
    zorg_voor_basis
    maak_server "$id"
    wacht_op_ssh aldus
    stuur_naar_server
    taken_naar_server
    mac_taken_uit
    log "Server-taken aanzetten"
    on_root 'systemctl start weerlab.target'
    on 'weerlab-melding "Weerlab" "Vakantieserver is aan en neemt het over."'
    log "Klaar. De server draait. Kijk over een half uur met: vakantie.sh status"
    ;;
  uit)
    [[ -n "$(server_ip)" ]] || die "er draait geen server $SERVER_NAAM"
    log "Server-taken stoppen"
    on_root 'systemctl stop weerlab.target "weerlab-*.timer" "weerlab-*.service"'
    haal_terug
    mac_taken_aan
    if [[ "${2:-}" == "--bewaar" ]]; then bewaar_snapshot; fi
    verwijder_server
    log "Klaar. De Mac doet het weer zelf."
    ;;
  status)
    if [[ -z "$(server_ip)" ]]; then echo "Er draait geen vakantieserver (kosten nu alleen de snapshot)."
    else hcloud server describe "$SERVER_NAAM" -o format='Server {{.Name}}: {{.Status}}, {{.ServerType.Name}}, {{.PublicNet.IPv4.IP}}'; echo; on weerlab status; fi
    ;;
  status-json)   # voor de menubalk-app: één regel JSON, geen opmaak
    ip=$(server_ip)
    if [[ -z "$ip" ]]; then printf '{"server":"uit","snapshot":%s}\n' "$([[ -n "$(snapshot_id)" ]] && echo true || echo false)"
    else
      t=$(on 'printf "%s %s " "$(sudo systemctl is-active weerlab.target)" "$(sudo systemctl list-units "weerlab-*" --state=failed --no-legend --plain | wc -l)"; df --output=pcent / | tail -1 | tr -dc 0-9' 2>/dev/null || echo "onbereikbaar 0 0")
      read -r actief mislukt schijf <<<"$t"
      typ=$(hcloud server describe "$SERVER_NAAM" -o format='{{.ServerType.Name}}' 2>/dev/null)
      printf '{"server":"aan","ip":"%s","type":"%s","taken":"%s","mislukt":%d,"schijf":%d}\n' "$ip" "$typ" "$actief" "${mislukt:-0}" "${schijf:-0}"
    fi
    ;;
  mislukt) on "sudo systemctl list-units 'weerlab-*' --state=failed --no-legend --plain | awk '{print \$1}'" ;;
  herstart) [[ -n "${2:-}" ]] || die "gebruik: vakantie.sh herstart TAAK"; on weerlab herstart "$(printf %q "$2")" ;;
  ssh) ssh "${SSH_OPTS[@]}" "aldus@$(server_ip)" ;;
  *) sed -n '2,15p' "$0"; exit 1 ;;
esac
