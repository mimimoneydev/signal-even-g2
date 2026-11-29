#!/usr/bin/env bash
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
NODE_ROOT="${NODE_ROOT:-/opt/node24}"
PC_USER="${PC_USER:-paperclip}"
PC_HOME="${PC_HOME:-/opt/paperclip}"
BIND="${PAPERCLIP_BIND:-lan}"

if [ "$(id -u)" -ne 0 ]; then
  echo "Run this script as root (sudo)." >&2
  exit 1
fi

if [ ! -x "$NODE_ROOT/bin/node" ]; then
  bash "$HERE/install-node24.sh" "$NODE_ROOT"
fi

id -u "$PC_USER" >/dev/null 2>&1 || useradd -r -m -d "$PC_HOME" -s /bin/bash "$PC_USER"
mkdir -p "$PC_HOME/data" "$PC_HOME/config"

set -a
if [ -f "$ROOT/.env" ]; then . "$ROOT/.env"; fi
set +a

cat > "$PC_HOME/.env" <<EOF
OPENROUTER_API_KEY=${OPENROUTER_API_KEY:-}
PAPERCLIP_SECRET=${PAPERCLIP_SECRET:-}
EOF
chown -R "$PC_USER:$PC_USER" "$PC_HOME"
chmod 600 "$PC_HOME/.env"

sudo -u "$PC_USER" env HOME="$PC_HOME" PATH="$NODE_ROOT/bin:$PATH" BROWSER=none \
  "$NODE_ROOT/bin/npx" --yes paperclipai@latest onboard --yes --bind "$BIND"

cat > /etc/systemd/system/paperclip.service <<UNIT
[Unit]
Description=Paperclip agent orchestration
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$PC_USER
Group=$PC_USER
WorkingDirectory=$PC_HOME
Environment=HOME=$PC_HOME
Environment=PATH=$NODE_ROOT/bin:/usr/bin:/bin
EnvironmentFile=-$PC_HOME/.env
ExecStart=$NODE_ROOT/bin/npx --yes paperclipai@latest onboard --yes --bind $BIND
Restart=always
RestartSec=5
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable --now paperclip
systemctl status paperclip --no-pager || true

echo "Paperclip is running on 127.0.0.1:3100 behind the $BIND preset."
echo "Add PAPERCLIP_SECRET=$PAPERCLIP_SECRET to the Paperclip MCP connection for Signal."
