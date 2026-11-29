# Signal G2 backend — VPS bundle

Upload this folder to the VPS. It contains the Signal backend (Node 22) **and** an optional Paperclip installation (Node 24) that runs as a separate service. Signal exposes an MCP endpoint at `/mcp`; Paperclip connects to it with a shared secret.

Start with **DEPLOY.md**. Do not upload your real `.env` from another machine — copy `.env.example` on the VPS and fill it there.

## Contents

- `src/`, `test/`, `tsconfig.json` — backend source and tests
- `package.json`, `package-lock.json` — standalone Node 22 package
- `.env.example` — all configuration keys
- `Caddyfile.example` — standalone Caddyfile for a clean VPS
- `Caddyfile.signal.conf` — Signal host blocks to append when Caddy already serves another app
- `nginx-signal.conf` — three nginx host blocks when the VPS already uses nginx
- `site/` — the project homepage at `g2.mimi.money`, with `render.sh` for real hostnames
- `ecosystem.config.cjs` — optional PM2 process config
- `signal.service` — optional systemd unit for the Node 22 backend
- `paperclip/` — Node 24 installer, systemd unit setup, Workspace configuration helper, MCP connection, brief and guide
- `scripts/set-webhook.sh` — registers the Telegram webhook
- `scripts/verify.sh` — checks health and Binance quote over HTTP/HTTPS
- `scripts/smoke.mjs` — full backend flow test without simulator or hardware
- `plugin/app.json.example` — the matching Even Hub whitelist entry
