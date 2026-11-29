# Paperclip on the same VPS

Signal and Paperclip run as **two separate services with two separate Node versions**:

- `signal.service` — Node 22, `/opt/signal-backend`, port 8787, SQLite in `data/`
- `paperclip.service` — Node 24.11+, `/opt/paperclip`, port 3100, its own data directory

They talk over the Signal MCP endpoint at `https://signal.mimi.money/mcp`, authenticated with `PAPERCLIP_SECRET`.

## Install

1. Set `PAPERCLIP_SECRET` in `/opt/signal-backend/.env` and restart Signal.
2. Run as root:
   ```bash
   cd /opt/signal-backend/paperclip
   chmod +x *.sh
   sudo ./install-paperclip.sh
   ```
   The script installs Node 24 into `/opt/node24`, creates a dedicated `paperclip` user, runs `npx paperclipai@latest onboard --yes --bind lan`, and enables `paperclip.service`.
3. Copy `mcp-connection.example.json`, replace the URL and secret, and add it as an MCP connection in Paperclip.
4. Expose `paperclip.mimi.money` through the authenticated Caddy route in `../Caddyfile.example`.
5. For the Workspace topology, run `./configure-workspace.sh` after `paperclipai auth login`. It enables the experimental flag, writes the MCP connection, creates the Briefing Analyst and schedules the weekday routine. Then follow `/opt/paperclip/config/OPERATOR_CHECKLIST.md` for Google OAuth consent. The Workspace account must be registered for Google Developer Preview. See `WORKSPACE.md`. No Google credential goes in this repo.

Use `--bind tailnet` instead of `lan` if you want Tailscale-only access during the demo.

## Verify

```bash
systemctl status signal paperclip --no-pager
curl -fsS https://signal.mimi.money/health
curl -fsS https://signal.mimi.money/mcp -H 'x-paperclip-secret: <your-secret>'
journalctl -u paperclip -f
```
