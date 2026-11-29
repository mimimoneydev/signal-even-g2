# Deploy Signal backend to a VPS

Node **22.5+** is required for `node:sqlite`. The process listens on `PORT` (default `8787`) and serves HTTP + WebSocket on that one port.

## 1. Upload

Copy this whole folder to the VPS, for example:

```bash
scp -r vps-bundle user@your-vps:/opt/signal-backend
```

Do **not** include a filled `.env`, `node_modules/`, or `data/*.sqlite` from your laptop.

## 2. Install and configure

```bash
cd /opt/signal-backend
npm install --omit=dev
cp .env.example .env
nano .env
```

For a first smoke test you can keep `TELEGRAM_MODE=mock` and leave every key blank. For a real bot, set:

- `TELEGRAM_MODE=real`
- `TELEGRAM_BOT_TOKEN` — from @BotFather `/newbot`
- `TELEGRAM_WEBHOOK_SECRET` — a random string you generate
- `OPENROUTER_API_KEY` — optional, for the `AI` badge instead of `RULES`
- `STT_API_KEY` — optional OpenAI key for live microphone transcription
- `PUBLIC_BASE_URL` — your final HTTPS origin, e.g. `https://signal.mimi.money`
- `PAPERCLIP_SECRET` — a random string shared with Paperclip; leave blank to disable `/mcp`

`SIGNAL_DB=data/signal.sqlite` is created automatically. Back up `data/` if you care about persisting paper orders and pairings.

## 3. Run it directly

```bash
npm start
```

In another shell:

```bash
chmod +x scripts/verify.sh
./scripts/verify.sh
PAPERCLIP_SECRET="$PAPERCLIP_SECRET" node scripts/smoke.mjs
```

You should see `{"ok":true}` from `/health`, a Binance quote from `/api/market/BTC`, and `PASS: session -> pair -> backtest -> interpret -> paper order -> undo -> alert -> telegram`.

## 4. HTTPS with Caddy

First check that no other service already owns the ports Signal needs:

```bash
sudo ss -tulpn | grep -E ':(80|443|8787|3100)\b' || true
```

Ports 80/443 are shared by Caddy, which is fine. If 8787 or 3100 is taken, change `PORT` in `.env` for Signal, or add `Environment=PORT=3101` to `paperclip.service`, and update the reverse-proxy ports below.

Render the project homepage with your real hostnames:

```bash
cd /opt/signal-backend/site
SITE_URL=https://g2.mimi.money \
SIGNAL_URL=https://signal.mimi.money \
PAPERCLIP_URL=https://paperclip.mimi.money \
./render.sh
```

**If another application already uses Caddy, do not replace its Caddyfile.** Append the Signal blocks instead:

```bash
sudo cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak.$(date +%F)
sudo sh -c 'cat /opt/signal-backend/Caddyfile.signal.conf >> /etc/caddy/Caddyfile'
sudo nano /etc/caddy/Caddyfile      # replace REPLACE_WITH_CADDY_HASH
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

If the existing Caddyfile already imports a `conf.d` directory, copy the file there instead:

```bash
sudo cp /opt/signal-backend/Caddyfile.signal.conf /etc/caddy/conf.d/signal.caddy
```

Only on a clean VPS with no existing Caddy sites:

```bash
sudo cp /opt/signal-backend/Caddyfile.example /etc/caddy/Caddyfile
sudo nano /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

Caddy obtains three certificates automatically, serves the static homepage, and proxies WebSocket upgrades to Signal. Open `https://g2.mimi.money` for the project site and `https://signal.mimi.money/health` for the backend.

### If the VPS already uses nginx

Use `nginx-signal.conf` instead of the Caddy blocks. Find the certificate paths your existing HTTPS sites use:

```bash
sudo grep -R "ssl_certificate" /etc/nginx/sites-enabled/ /etc/nginx/conf.d/ 2>/dev/null | head
```

Then copy the template and correct the paths:

```bash
sudo cp /opt/signal-backend/nginx-signal.conf /etc/nginx/conf.d/signal.conf
sudo nano /etc/nginx/conf.d/signal.conf
sudo htpasswd -c /etc/nginx/.paperclip_htpasswd demo
sudo nginx -t
sudo systemctl reload nginx
```

The template already contains all three hosts, WebSocket headers for Signal/Paperclip, and the static root for the homepage. If another config already serves one of these hostnames, remove that duplicate server block before reloading.

## 5. Register the Telegram webhook

Only for `TELEGRAM_MODE=real`:

```bash
chmod +x scripts/set-webhook.sh
./scripts/set-webhook.sh
```

It reads `.env` and calls `setWebhook` with `PUBLIC_BASE_URL` plus the secret. The script then prints `getWebhookInfo`. Also send `/setprivacy` to @BotFather and disable privacy mode so the bot sees ordinary group messages.

## 6. Keep it running

With PM2:

```bash
npm install -g pm2
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup
```

Or with systemd: create a `signal` user, copy the app to `/opt/signal-backend`, install the unit, and enable it:

```bash
sudo cp signal.service /etc/systemd/system/signal.service
sudo systemctl daemon-reload
sudo systemctl enable --now signal
sudo journalctl -u signal -f
```

## 7. Install Paperclip alongside Signal

Signal stays on Node 22; Paperclip installs under its own Node 24.11+ binary and user, so the two services cannot interfere.

```bash
cd /opt/signal-backend/paperclip
chmod +x *.sh
sudo ./install-paperclip.sh
```

The script installs Node 24 to `/opt/node24`, creates the `paperclip` user and `/opt/paperclip` data directory, runs `npx paperclipai@latest onboard --yes --bind lan`, and enables `paperclip.service`. For Tailscale-only access set `PAPERCLIP_BIND=tailnet` before running it.

Then add `paperclip.mimi.money` to the Caddyfile using the authenticated route in `Caddyfile.example`, generate a hash with `caddy hash-password`, and reload Caddy. In Paperclip, add an MCP connection using `paperclip/mcp-connection.example.json`: URL `https://signal.mimi.money/mcp` and header `x-paperclip-secret: <PAPERCLIP_SECRET>`.

For the Workspace topology, run the configuration helper after Paperclip is healthy:

```bash
cd /opt/signal-backend/paperclip
BROWSER=none /opt/node24/bin/npx --yes paperclipai@latest auth login
export PAPERCLIP_API_KEY=<board-token>
sudo -E PAPERCLIP_API_KEY="$PAPERCLIP_API_KEY" COMPANY_ID=<id> PROJECT_ID=<id> ./configure-workspace.sh
cat /opt/paperclip/config/OPERATOR_CHECKLIST.md
```

The script enables the experimental Google Workspace flag, writes the Signal MCP connection with the shared secret, creates the Briefing Analyst and schedules the weekday routine. You still need to complete Google OAuth consent in Paperclip, choose Gmail/Drive/Calendar as read-only, and confirm the signing-in account is registered for Google Workspace Developer Preview. Full brief and fallback notes are in `paperclip/WORKSPACE.md`. No Google credential is stored in this bundle.

Verify both services:

```bash
systemctl status signal paperclip --no-pager
curl -fsS https://signal.mimi.money/health
curl -fsS https://signal.mimi.money/mcp -H 'x-paperclip-secret: <your-secret>'
journalctl -u paperclip -f
```

## 8. Update the glasses plugin

Copy `plugin/app.json.example` into `apps/signal-g2/app.json` in your dev repo, replacing `https://signal.mimi.money` with your real HTTPS origin. Then:

```bash
npm run pack -w apps/signal-g2
```

Upload the new `signal.ehpk` through the Even developer portal. The whitelist must match the deployed origin exactly — scheme, host and port.

## Firewall

Only ports 80 and 443 need to be public. Keep 8787 bound to localhost or restricted to your IP; Caddy/nginx reaches it locally.
