#!/usr/bin/env bash
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"

if [ -f "$ROOT/.env" ]; then
  set -a
  . "$ROOT/.env"
  set +a
fi

SITE_URL="${SITE_URL:-https://g2.mimi.money}"
SIGNAL_URL="${SIGNAL_URL:-${PUBLIC_BASE_URL:-https://signal.mimi.money}}"
PAPERCLIP_URL="${PAPERCLIP_URL:-https://paperclip.mimi.money}"
REPO_URL="${REPO_URL:-https://github.com/mimimoneydev/signal-even-g2}"
DEMO_URL="${DEMO_URL:-https://github.com/mimimoneydev/signal-even-g2/releases/download/v0.2.0/signal-futures-g2-demo.mp4}"

python3 - "$HERE/index.template.html" "$HERE/index.html" "$SITE_URL" "$SIGNAL_URL" "$PAPERCLIP_URL" "$REPO_URL" "$DEMO_URL" <<'PY'
import sys
src, dst, site, signal, paperclip, repo, demo = sys.argv[1:8]
text = open(src, encoding='utf-8').read()
values = {
    '{{SITE_URL}}': site,
    '{{SIGNAL_URL}}': signal,
    '{{PAPERCLIP_URL}}': paperclip,
    '{{REPO_URL}}': repo,
    '{{DEMO_URL}}': demo,
}
for key, value in values.items():
    text = text.replace(key, value)
open(dst, 'w', encoding='utf-8').write(text)
print(dst)
print('site', site)
print('signal', signal)
print('paperclip', paperclip)
PY
