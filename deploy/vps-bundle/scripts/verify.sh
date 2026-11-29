#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -f .env ]; then
  set -a
  . ./.env
  set +a
fi

base="${PUBLIC_BASE_URL:-http://127.0.0.1:8787}"
base="${base%/}"

echo "== health =="
curl -fsS "${base}/health"
echo

echo "== market =="
curl -fsS "${base}/api/market/BTC" | head -c 400
echo

echo "== done =="
