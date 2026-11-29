#!/usr/bin/env bash
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
BUNDLE="$HERE/vps-bundle.tar.gz"

if [ "$#" -lt 2 ]; then
  echo "Usage: $0 <vps-host-or-ip> <ssh-user> [ssh-key-path] [ssh-port]" >&2
  echo "Example: $0 123.45.67.89 root ~/.ssh/signal_deploy_ed25519 22" >&2
  exit 1
fi

HOST="$1"
USERNAME="$2"
KEY="${3:-$HOME/.ssh/id_ed25519}"
PORT="${4:-22}"
REMOTE_DIR="${REMOTE_DIR:-/opt/signal-backend}"

if [ ! -f "$BUNDLE" ]; then
  echo "Bundle not found: $BUNDLE" >&2
  exit 1
fi
if [ ! -f "$KEY" ]; then
  echo "SSH key not found: $KEY" >&2
  exit 1
fi

echo "== Checking SSH connection =="
ssh -p "$PORT" -i "$KEY" -o StrictHostKeyChecking=accept-new "$USERNAME@$HOST" 'echo connected; hostname'

echo "== Uploading bundle =="
scp -P "$PORT" -i "$KEY" -o StrictHostKeyChecking=accept-new "$BUNDLE" "$USERNAME@$HOST:/tmp/vps-bundle.tar.gz"

echo "== Extracting bundle to $REMOTE_DIR =="
ssh -p "$PORT" -i "$KEY" "$USERNAME@$HOST" \
  "sudo mkdir -p '$REMOTE_DIR' && sudo tar -xzf /tmp/vps-bundle.tar.gz --strip-components=1 -C '$REMOTE_DIR' && sudo chown -R root:root '$REMOTE_DIR'"

echo
echo "Bundle deployed. Next, on the VPS:"
echo "  cd $REMOTE_DIR"
echo "  nano .env"
echo "  npm install --omit=dev"
echo "  npm start"
echo
echo "Then follow $REMOTE_DIR/DEPLOY.md for Caddy, Paperclip and Workspace setup."
echo "If Caddy already serves another app, append Caddyfile.signal.conf — do not replace /etc/caddy/Caddyfile."
echo "If the VPS uses nginx, copy nginx-signal.conf to /etc/nginx/conf.d/signal.conf instead."
echo "DNS reminder: g2.mimi.money, signal.mimi.money and paperclip.mimi.money must point to $HOST before Caddy issues certificates."
