# Google Workspace topology

This is the Work-side extension of the Paperclip integration. It keeps Signal unchanged and lets a Paperclip agent combine a person's Google Workspace context with the paper exchange tools already exposed over MCP.

## What it adds

- **Google Calendar** — next meeting, time and attendees.
- **Gmail** — urgent threads addressed to the person or mentioning a decision.
- **Google Drive** — a linked brief, doc or sheet relevant to the meeting.
- **Signal MCP** — `signal.backtest`, `signal.interpret`, `signal.session`, `signal.notify`.

The agent writes one short artifact and sends one short Telegram note through `signal.notify`. The G2 card stays the same: glance, tap, three-second undo.

## Configuration

The VPS bundle now includes `paperclip/configure-workspace.sh`, which automates the API-driven parts: enabling the experimental flag, writing the Signal MCP connection config with the shared secret substituted, creating the Briefing Analyst agent, and creating a weekday routine with a trigger.

```bash
cd /opt/signal-backend/paperclip
BROWSER=none /opt/node24/bin/npx --yes paperclipai@latest auth login
export PAPERCLIP_API_KEY=<board-token>
sudo -E PAPERCLIP_API_KEY="$PAPERCLIP_API_KEY" COMPANY_ID=<id> PROJECT_ID=<id> ./configure-workspace.sh
```

Manual steps remain in `/opt/paperclip/config/OPERATOR_CHECKLIST.md`:

1. In Paperclip, confirm **Settings → Experimental → Google Workspace connector (Paperclip)** (`enableGoogleWorkspaceConnector`) is on. It is off by default while Google app verification is pending; the script attempts to enable it through `PATCH /api/instance/settings/experimental`.
2. Confirm the signing-in Google Workspace account is registered for **Google Workspace Developer Preview**. Without that registration Google refuses before consent and tools will not run.
3. Open **Connectors → Google Workspace**, sign in as the registered user, select Gmail, Drive and Calendar, and set each to **Read only**. Leave reads `Allowed` and writes `Off` or `Ask first` on the Permissions tab.
4. Open **Connectors → Connect your own MCP server** and paste the URL/header from `/opt/paperclip/config/mcp-connection.json`.

The Paperclip-managed sign-in may depend on Cloud enrollment. If it is not offered on a self-hosted instance, use your own Google OAuth client or link Google through Composio/Arcade. No Google credential is stored in this repository.

## Agent brief

```text
Name: Briefing Analyst
Goal: Give the wearer a calm, two-line brief before the next meeting.

Connections: Google Calendar (read-only), Gmail (read-only), Drive (read-only), Signal paper tools.

Steps:
1. Read the next Calendar event: title, start time, attendees.
2. Find at most two Gmail threads that need a decision or reply, with no full message bodies in the output.
3. Find one linked Drive doc or sheet, if present.
4. Call signal.backtest for BTC and signal.interpret with a one-line prompt.
5. Write an artifact: meeting, two mail items, one Drive link, BTC reading and the A/B/C options.
6. Call signal.notify with a maximum of 400 characters: "Next: <meeting> at <time>. <mail summary>. BTC reading: <headline>. Options A/B/C ready on G2."

Rules: paper only, no trading advice, no secrets, no full message bodies, max 400 characters in the Telegram note.
```

## Example output

```text
Next: launch review at 14:30. Two decisions pending: pricing and ship date.
BTC reading: trend up, drawdown contained. Options A/B/C ready on G2.
```

## Fallback

If the built-in connector is hidden on demo day, link Google through **Composio** or **Arcade** in Paperclip instead. That still avoids raw API keys in the repo, but adds a third-party account link.

## Why it helps both tracks

- **Track 03 · Exchanges & Stocks:** every recommendation still comes from server-computed Binance metrics and a reversible paper ledger.
- **Track 04 · AI Assistants & Work:** Calendar, Gmail and Drive are the everyday work context; Paperclip supplies the agent, routine, artifact and audit trail.

Honest submission wording: *"Workspace access is user-authorized in Paperclip; no Google credentials are stored in the project. The demo uses a Workspace account registered for Google Developer Preview, with the built-in connector enabled experimentally."*
