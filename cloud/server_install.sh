#!/bin/bash
# server_install.sh — richt een verse Ubuntu 24.04-server in als Weerlab-vakantieserver.
#
# Wordt door `vakantie.sh bouw` als root op de server gedraaid, samen met:
#   /root/weerlab-cloud/            (deze map: shims, weerlab-opdracht, launchd_naar_systemd.py)
#   /root/weerlab-cloud/requirements-mac.txt  (pip freeze van de Mac, door vakantie.sh gemaakt)
#
# Het script is veilig om nogmaals te draaien.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
WL_USER=aldus
PYVER=3.13
log() { printf '\n== %s\n' "$*"; }

log "Tijdzone en taal (planningen draaien op Nederlandse tijd)"
timedatectl set-timezone Europe/Amsterdam
locale-gen nl_NL.UTF-8 en_US.UTF-8 >/dev/null
update-locale LANG=nl_NL.UTF-8

log "Systeempakketten"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -yq --no-install-recommends \
  git rsync curl ca-certificates jq unzip bc ffmpeg imagemagick \
  build-essential pkg-config libeccodes-dev libeccodes-tools libgeos-dev libproj-dev proj-bin \
  gdal-bin libgdal-dev fonts-dejavu fonts-liberation \
  ufw fail2ban unattended-upgrades apt-listchanges locales
# rclone (actuele versie van rclone.org, niet de oude uit Ubuntu)
if ! command -v rclone >/dev/null; then curl -fsSL https://rclone.org/install.sh | bash; fi
# Node.js 22 (voor wrangler en de webtests)
if ! command -v node >/dev/null || [[ "$(node -v)" != v22* ]]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -yq nodejs
fi

log "Beveiliging: automatische updates, firewall, alleen inloggen met sleutel"
dpkg-reconfigure -f noninteractive unattended-upgrades
cat > /etc/ssh/sshd_config.d/10-weerlab.conf <<'EOF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
EOF
systemctl reload ssh || systemctl reload sshd || true
ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw --force enable
systemctl enable --now fail2ban

log "Gebruiker $WL_USER met dezelfde paden als op de Mac (/Users/aldus -> /home/aldus)"
id "$WL_USER" >/dev/null 2>&1 || useradd -m -s /bin/bash "$WL_USER"
mkdir -p /Users
[[ -L /Users/$WL_USER ]] || ln -s "/home/$WL_USER" "/Users/$WL_USER"
install -d -o "$WL_USER" -g "$WL_USER" -m 700 "/home/$WL_USER/.ssh"
if [[ -f /root/.ssh/authorized_keys ]]; then
  install -o "$WL_USER" -g "$WL_USER" -m 600 /root/.ssh/authorized_keys "/home/$WL_USER/.ssh/authorized_keys"
fi
# Mac-mappen die scripts verwachten
sudo -u "$WL_USER" mkdir -p "/home/$WL_USER/Library/Application Support" "/home/$WL_USER/Library/Logs" \
  "/home/$WL_USER/Library/LaunchAgents" "/home/$WL_USER/Documents" "/home/$WL_USER/.config"
install -d -m 750 -o root -g "$WL_USER" /etc/weerlab

log "Python $PYVER in /opt/weerlab-venv (zelfde versie als op de Mac)"
if ! command -v uv >/dev/null; then curl -LsSf https://astral.sh/uv/install.sh | env UV_INSTALL_DIR=/usr/local/bin sh; fi
export UV_PYTHON_INSTALL_DIR=/opt/uv-python
uv python install "$PYVER"
[[ -x /opt/weerlab-venv/bin/python ]] || uv venv --python "$PYVER" /opt/weerlab-venv
REQ="$HERE/requirements-mac.txt"
if [[ -f "$REQ" ]]; then
  # Mac-only pakketten eruit; de rest één voor één, zodat één onmogelijk pakket de rest niet tegenhoudt.
  grep -viE '^(pyobjc|rumps|py2app|pywebview|appnope|macholib|-e |#)|@ file://' "$REQ" | sed '/^\s*$/d' > /tmp/req-linux.txt
  if ! uv pip install --python /opt/weerlab-venv/bin/python -r /tmp/req-linux.txt; then
    echo "Samen installeren mislukt; nu per pakket:"
    : > /root/pip-mislukt.txt
    while read -r pkg; do
      uv pip install --python /opt/weerlab-venv/bin/python "$pkg" >/dev/null 2>&1 || echo "$pkg" | tee -a /root/pip-mislukt.txt
    done < /tmp/req-linux.txt
  fi
fi
# Python-paden van de Mac laten wijzen naar de venv
ln -sf /opt/weerlab-venv/bin/python /usr/local/bin/python3
ln -sf /opt/weerlab-venv/bin/python /usr/local/bin/python
ln -sf /opt/weerlab-venv/bin/pip /usr/local/bin/pip3
mkdir -p /Library/Frameworks/Python.framework/Versions/3.13/bin /opt/homebrew/bin
ln -sf /opt/weerlab-venv/bin/python /Library/Frameworks/Python.framework/Versions/3.13/bin/python3
for tool in python3 rclone node npx ffmpeg ffprobe git gh; do
  src=$(command -v "$tool" || true)
  [[ "$tool" == python3 ]] && src=/opt/weerlab-venv/bin/python
  [[ -n "$src" ]] && ln -sf "$src" "/opt/homebrew/bin/$tool"
done

log "Hulpprogramma's (stat/osascript-vertaling, meldingen, weerlab-opdracht)"
install -m 755 "$HERE/shims/stat" /usr/local/bin/stat
install -m 755 "$HERE/shims/osascript" /usr/local/bin/osascript
install -m 755 "$HERE/shims/osascript" /usr/bin/osascript
install -m 755 "$HERE/shims/weerlab-melding" /usr/local/bin/weerlab-melding
install -m 755 "$HERE/weerlab" /usr/local/bin/weerlab
install -m 644 "$HERE/launchd_naar_systemd.py" /usr/local/lib/launchd_naar_systemd.py
# Ed mag taken herstarten zonder root-wachtwoord
cat > /etc/sudoers.d/weerlab <<EOF
$WL_USER ALL=(root) NOPASSWD: /usr/bin/systemctl
EOF
chmod 440 /etc/sudoers.d/weerlab
usermod -aG systemd-journal "$WL_USER"

log "Melding als een taak faalt"
cat > /etc/systemd/system/wl-faal@.service <<'EOF'
[Unit]
Description=Melding: %i is mislukt

[Service]
Type=oneshot
ExecStart=/usr/local/bin/weerlab-melding "Weerlab-taak mislukt" "%i is mislukt op de vakantieserver"
EOF
systemctl daemon-reload

log "Git-identiteit (zelfde als op de Mac; door vakantie.sh meegegeven)"
if [[ -f "$HERE/gitconfig" ]]; then install -o "$WL_USER" -g "$WL_USER" -m 644 "$HERE/gitconfig" "/home/$WL_USER/.gitconfig"; fi
sudo -u "$WL_USER" bash -c 'ssh-keyscan -t ed25519 github.com >> ~/.ssh/known_hosts 2>/dev/null; sort -u -o ~/.ssh/known_hosts ~/.ssh/known_hosts'
if [[ ! -f /home/$WL_USER/.ssh/id_ed25519 ]]; then
  sudo -u "$WL_USER" ssh-keygen -q -t ed25519 -N '' -C "weerlab-vakantieserver" -f "/home/$WL_USER/.ssh/id_ed25519"
fi

log "Klaar"
[[ -s /root/pip-mislukt.txt ]] && { echo "Let op, deze Python-pakketten lukten niet:"; cat /root/pip-mislukt.txt; }
echo "Publieke sleutel voor GitHub (deploy key met schrijfrechten op aldused/weerkaarten):"
cat "/home/$WL_USER/.ssh/id_ed25519.pub"
