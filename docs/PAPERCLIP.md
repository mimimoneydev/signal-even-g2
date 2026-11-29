# Paperclip integration

Signal runs on the VPS with Node 22 because it uses `node:sqlite`. Paperclip needs Node 24.11+ and its own embedded PostgreSQL, so both run on the same VPS as **separate services**:

| Service | Node | Dir | Port | State |
|---|---|---|---|---|
| `signal.service` | 22.5+ | `/opt/signal-backend` | 8787 | `data/signal.sqlite` |
| `paperclip.service` | 24.11+ | `/opt/paperclip` | 3100 | `/opt/paperclip/data` |

They communicate over an authenticated MCP endpoint on Signal:

```text
https://signal.mimi.money/mcp
header: x-paperclip-secret: <PAPERCLIP_SECRET>
```

Set `PAPERCLIP_SECRET` in `server/.env` (or the VPS `.env`). If it is blank, `/mcp` returns 404 and the rest of Signal is unchanged.

## MCP tools exposed to Paperclip agents

- `signal.session` — paper positions, equity, alerts
- `signal.backtest` — deterministic SMA7/25 over 96 public Binance candles
- `signal.interpret` — strict-JSON OpenRouter reading with `RULES` fallback
- `signal.options.choose` — choose A/B/C and place a reversible paper order
- `signal.paper.undo` — cancel a paper order and restore the position
- `signal.alert.arm` — arm a Telegram/G2 price alert
- `signal.notify` — send a short Telegram note for a brief or alert

All tools are paper-only. No wallet, exchange keys or real orders are involved.

## Deployment

The VPS bundle contains `paperclip/install-node24.sh` and `paperclip/install-paperclip.sh`. Run `install-paperclip.sh` as root after setting `PAPERCLIP_SECRET`. It installs Node 24 under `/opt/node24`, creates a dedicated `paperclip` user, starts Paperclip on `127.0.0.1:3100` with the `lan` bind preset, and enables `paperclip.service`.

Put Paperclip behind its own authenticated Caddy host. See `deploy/vps-bundle/Caddyfile.example` and `deploy/vps-bundle/DEPLOY.md` step 7.

## Google Workspace topology

Paperclip can also connect Gmail, Calendar and Drive. `paperclip/configure-workspace.sh` enables the experimental **Google Workspace connector (Paperclip)** flag, writes the Signal MCP connection, creates the Briefing Analyst and schedules a weekday routine. The agent combines the next meeting, up to two Gmail decisions and one Drive link with `signal.backtest` / `signal.interpret`, writes an artifact, and sends a short note with `signal.notify`. The signing-in Workspace account must be registered for Google Developer Preview; Paperclip-managed sign-in may also require Cloud enrollment, in which case use your own OAuth client or Composio/Arcade. No Google credential is stored in this repo. See `docs/WORKSPACE.md`.

## Why both tracks

- **Exchanges & Stocks:** Paperclip agents call real Binance-derived tools and manage a reversible paper ledger with alerts and budgets.
- **AI Assistants & Work:** the same agents receive goals, skills, routines, approvals and an auditable MCP tool history through Paperclip's org chart.

Keep the G2 experience unchanged: one glance, one tap to send, three-second undo. Paperclip is the backstage organization, not a dependency of the glasses card.
