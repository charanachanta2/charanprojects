#!/usr/bin/env bash
# Puts the site on an Ubuntu server, next to apps that are already there.
#   sudo bash deploy/install.sh
# Safe to run again: it updates the program and keeps your projects, settings and password.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run it with sudo."; exit 1; }
SRC=$(cd "$(dirname "$0")/.." && pwd); APP=/opt/charanprojects; DATA=/var/lib/charanprojects; CONF=/etc/charanprojects.env; PORT=3100
say() { printf '\n== %s\n' "$*"; }
clean() { printf %s "$1" | sed -E $'s/(\x1b|\\^\\[)?\\[20[01]~//g' | tr -d '\000-\037\177'; } # some browser terminals wrap pasted text in invisible codes
[ -f "$SRC/dist/server.mjs" ] || { echo "dist/server.mjs is missing. Unpack the whole download again."; exit 1; }

say "Checking this server"
NODE=$(command -v node || true)
[ -n "$NODE" ] && "$NODE" -e 'process.exit(+process.versions.node.split(".")[0]>=22?0:1)' || { echo "Node 22 is needed. It comes with Hush: install Hush first."; exit 1; }
command -v caddy >/dev/null || { echo "Caddy is needed. It comes with Hush: install Hush first."; exit 1; }
[ -s /etc/caddy/Caddyfile ] || { echo "/etc/caddy/Caddyfile is empty or missing, so nothing was changed."; exit 1; }
command -v git >/dev/null || { apt-get update -q; apt-get install -yq git; }
FREE=$(df -Pm /var/lib | awk 'NR==2{print $4}'); [ "$FREE" -gt 1500 ] || { echo "Only $FREE MB of disk is free. At least 1500 MB is needed."; exit 1; }
if ! systemctl is-active -q charanprojects && ss -ltnH "sport = :$PORT" | grep -q .; then echo "Another program is already using port $PORT."; exit 1; fi

DOMAIN=$(sed -n 's/^PUBLIC_URL=https:\/\///p' "$CONF" 2>/dev/null || true)
if [ -z "$DOMAIN" ]; then
  read -rp "Web address [projectsbycharan.duckdns.org]: " DOMAIN </dev/tty; DOMAIN=$(clean "$DOMAIN" | tr 'A-Z' 'a-z' | tr -d ' ')
  DOMAIN=${DOMAIN:-projectsbycharan.duckdns.org}; DOMAIN=${DOMAIN#https://}; DOMAIN=${DOMAIN%/}
  [[ "$DOMAIN" =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] || { echo "That address doesn't look right. Run this again."; exit 1; }
fi
if grep -qF "$DOMAIN" /etc/caddy/Caddyfile; then echo "$DOMAIN is already used by another app on this server."; exit 1; fi
PUB=$(curl -4fsS --max-time 10 https://api.ipify.org || true); HAS=$(getent ahostsv4 "$DOMAIN" | awk 'NR==1{print $1}' || true)
if [ -n "$PUB" ] && [ "$HAS" != "$PUB" ]; then echo "$DOMAIN points to ${HAS:-nothing yet}, but this server is $PUB."; echo "On duckdns.org, add the name and set its IP to $PUB. Then run this again."; exit 1; fi

say "Installing the program"
id charanprojects >/dev/null 2>&1 || useradd --system --home-dir "$DATA" --shell /usr/sbin/nologin charanprojects
install -d -o charanprojects -g charanprojects -m 750 "$DATA"
if [ "$SRC" != "$APP" ]; then mkdir -p "$APP"; rm -rf "$APP/dist.new"; cp -R "$SRC/dist" "$APP/dist.new"; rm -rf "$APP/dist"; mv "$APP/dist.new" "$APP/dist"; rm -rf "$APP/seed"; cp -R "$SRC/seed" "$APP/seed"; fi
chown -R root:root "$APP"; chmod -R a+rX,go-w "$APP"
printf 'PUBLIC_URL=https://%s\nPORT=%s\nHOST=127.0.0.1\nDATA_DIR=%s\nNODE_ENV=production\n' "$DOMAIN" "$PORT" "$DATA" > "$CONF"; chmod 644 "$CONF"
install -m 755 "$SRC/deploy/charanprojects" /usr/local/bin/charanprojects
# The limits keep this site from ever slowing down the other apps here.
cat > /etc/systemd/system/charanprojects.service <<T
[Unit]
Description=charanprojects
After=network-online.target
Wants=network-online.target
[Service]
User=charanprojects
EnvironmentFile=$CONF
WorkingDirectory=$APP
ExecStart=$NODE --max-old-space-size=160 dist/server.mjs
Restart=always
RestartSec=3
TimeoutStopSec=30
MemoryHigh=320M
MemoryMax=420M
TasksMax=120
CPUWeight=40
Nice=5
OOMScoreAdjust=500
NoNewPrivileges=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectSystem=strict
ProtectHome=yes
ProtectKernelTunables=yes
ProtectControlGroups=yes
RestrictSUIDSGID=yes
ReadWritePaths=$DATA
InaccessiblePaths=-/etc/hush -/var/lib/hush
[Install]
WantedBy=multi-user.target
T
systemctl daemon-reload

if ! runuser -u charanprojects -- grep -q '"hash"' "$DATA/site.json" 2>/dev/null; then
  say "Your password (for signing in and for git push). At least 12 characters; typing stays hidden"
  while :; do
    read -rsp "Password: " A </dev/tty; echo; read -rsp "Again: " B </dev/tty; echo; A=$(clean "$A"); B=$(clean "$B")
    [ "$A" = "$B" ] || { echo "  Those were different. Try again."; continue; }
    printf %s "$A" | charanprojects run password && break
  done; unset A B
fi
# A few projects failing to copy must not stop the site: run this again to retry them.
systemctl stop charanprojects 2>/dev/null || true
say "Copying your projects from GitHub"
charanprojects run seed "$APP/seed/projects.json" || echo "Some projects could not be copied. Run this again later to retry."
systemctl enable -q charanprojects; systemctl restart charanprojects
for _ in $(seq 20); do curl -fsS "http://127.0.0.1:$PORT/health" >/dev/null 2>&1 && break; sleep 1; done
curl -fsS "http://127.0.0.1:$PORT/health" >/dev/null || { echo "The site didn't start. The reason is below:"; journalctl -u charanprojects -n 20 --no-pager; exit 1; }

say "Connecting the web address"
mkdir -p /etc/caddy/sites
printf '%s {\n\tencode zstd gzip\n\treverse_proxy 127.0.0.1:%s\n}\n' "$DOMAIN" "$PORT" > /etc/caddy/sites/charanprojects.caddy
LINE='import /etc/caddy/sites/*.caddy'; cp -p /etc/caddy/Caddyfile /etc/caddy/Caddyfile.before-charanprojects
grep -qxF "$LINE" /etc/caddy/Caddyfile || printf '\n%s\n' "$LINE" >> /etc/caddy/Caddyfile
# Checked before it is used, so a mistake here can't take the other apps offline.
if ! caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/tmp/caddy-check 2>&1; then
  cp -p /etc/caddy/Caddyfile.before-charanprojects /etc/caddy/Caddyfile; rm -f /etc/caddy/sites/charanprojects.caddy; tail -5 /tmp/caddy-check; echo "The web address could not be connected. Everything else on this server is unchanged."; exit 1
fi
# Running Hush's installer again rewrites the Caddyfile. This puts the line back whenever Caddy starts.
mkdir -p /etc/systemd/system/caddy.service.d
printf '[Service]\nExecStartPre=+/bin/sh -c '"'"'grep -qxF "%s" /etc/caddy/Caddyfile || printf "\\\\n%%%%s\\\\n" "%s" >> /etc/caddy/Caddyfile'"'"'\n' "$LINE" "$LINE" > /etc/systemd/system/caddy.service.d/charanprojects.conf
systemctl daemon-reload; systemctl reload caddy
for _ in $(seq 30); do curl -fsS --max-time 5 "https://$DOMAIN/health" >/dev/null 2>&1 && { printf '\n\nYour site is live: https://%s\nSign in at https://%s/login as: charan\n' "$DOMAIN" "$DOMAIN"; exit 0; }; sleep 2; done
echo; echo "The site is running, but https://$DOMAIN isn't answering yet. The certificate can take a few minutes."; echo "If it still doesn't open, run: journalctl -u caddy -n 30"
