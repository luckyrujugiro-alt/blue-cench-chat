#!/bin/bash
# Puts Blue Cench on an empty Ubuntu server. Run it as root. Running it again is safe: it keeps your settings and data.
set -euo pipefail
cd "$(dirname "$0")"
say() { printf '\n\033[1;36m%s\033[0m\n' "$*"; }; die() { printf '\n\033[1;31m%s\033[0m\n' "$*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "Run this as root:  sudo ./install.sh"
. /etc/os-release; case "$ID" in ubuntu|debian) ;; *) die "This script is for Ubuntu or Debian. This server has $PRETTY_NAME." ;; esac
IP=$(curl -4fsS --max-time 10 https://api.ipify.org || curl -4fsS --max-time 10 https://ifconfig.me) || die "This server has no internet connection."
if [ ! -f .env ]; then
  DOMAIN=${DOMAIN:-mrshopkicks.com}; NAME=${NAME:-bluecench}
  EMAIL=${EMAIL:-}; [ -n "$EMAIL" ] || read -rp "Contact email that people may see: " EMAIL
  OWNER=${OWNER:-}; [ -n "$OWNER" ] || read -rp "Name of the owner, shown on the Privacy page: " OWNER
  [[ "$EMAIL" =~ ^[^@[:space:]\'\"]+@[^@[:space:]\'\"]+\.[^@[:space:]\'\"]+$ ]] || die "That email address is not right."; [[ "$OWNER" =~ ^[^\'\"\$\\]{2,80}$ ]] || die "Use a plain name without quotes."
  s() { openssl rand -hex 24; }
  umask 077
  cat > .env <<X
SITE=$NAME.$DOMAIN
API_SITE=api.$DOMAIN
ADMIN_SITE=admin.$DOMAIN
CDN_SITE=cdn.$DOMAIN
SERVER_IP=$IP
PUBLIC_URL=https://$NAME.$DOMAIN
CONTACT_EMAIL=$EMAIL
OWNER_NAME='$OWNER'
PUSH_CONTACT=mailto:$EMAIL
DB_PASSWORD=$(s)
SETUP_CODE=$(openssl rand -hex 5)
TURN_SECRET=$(s)
STUN_URLS=stun:$IP:3478
TURN_URLS=turn:$IP:3478?transport=udp,turn:$IP:3478?transport=tcp
# Email, for example smtps://user:password@smtp.example.com
SMTP_URL=
MAIL_FROM=
X
  umask 022
fi
get() { sed -n "s/^$1=//p" .env | head -1; }
SITE=$(get SITE); [ "$(get SERVER_IP)" = "$IP" ] || sed -i "s/$(get SERVER_IP)/$IP/g" .env
say "1/5  Checking the domain names"
missing=""; for n in $SITE $(get API_SITE) $(get ADMIN_SITE) $(get CDN_SITE); do
  got=$(getent ahostsv4 "$n" | awk 'NR==1{print $1}' || true); if [ "$got" = "$IP" ]; then echo "  ok       $n"; else echo "  missing  $n  ->  $IP   (now: ${got:-nothing})"; missing=1; fi; done
[ -z "$missing" ] || { echo; echo "  Add an A record with the value $IP for each missing name, where the domain is managed."; echo "  You can go on now. HTTPS starts by itself when the names point here."; }
say "2/5  Installing Docker and the firewall"
export DEBIAN_FRONTEND=noninteractive; apt-get update -qq; apt-get install -y -qq ca-certificates curl git ufw openssl unattended-upgrades cron >/dev/null
command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh >/dev/null
docker compose version >/dev/null 2>&1 || apt-get install -y -qq docker-compose-plugin >/dev/null
SSH=$( (sshd -T 2>/dev/null || true) | awk '$1=="port"{print $2; exit}'); ufw allow "${SSH:-22}/tcp" >/dev/null; for p in 80/tcp 443/tcp 443/udp 3478/tcp 3478/udp 49160:49400/udp; do ufw allow $p >/dev/null; done; ufw --force enable >/dev/null
if [ "$(awk '/MemTotal/{print int($2/1024)}' /proc/meminfo)" -lt 3000 ] && [ ! -f /swapfile ]; then fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile && echo '/swapfile none swap sw 0 0' >> /etc/fstab; fi
say "3/5  Building and starting Blue Cench. The first time takes a few minutes"
docker compose -f compose.yml up -d --build --remove-orphans
for i in $(seq 90); do docker compose -f compose.yml exec -T app node -e "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" 2>/dev/null && break; [ "$i" = 90 ] && { docker compose -f compose.yml logs --tail 40 app; die "The app did not start. The lines above say why."; }; sleep 2; done
say "4/5  Daily backups at 03:15, kept for 14 days in /var/backups/bluecench"
chmod +x backup.sh update.sh; echo "15 3 * * * root $PWD/backup.sh >> /var/log/bluecench-backup.log 2>&1" > /etc/cron.d/bluecench
say "5/5  Checking the public address"
if curl -fsS --max-time 60 --retry 8 --retry-delay 5 --retry-all-errors "https://$SITE/health" >/dev/null 2>&1; then echo "  https://$SITE works."; else echo "  https://$SITE does not answer yet. Check the domain names above, wait some minutes, then run this again."; fi
if [ "$(docker compose -f compose.yml exec -T db psql -U bluecench -Atc 'select count(*) from users')" = 0 ]; then
  say "No accounts yet. Two choices:"
  echo "  A) Bring your accounts:  copy your backup file here, then run   ./load-backup.sh the-file.bcbackup"
  echo "  B) Start new:            open https://$SITE and sign up. You become the founder with this setup code:  $(get SETUP_CODE)"
fi
