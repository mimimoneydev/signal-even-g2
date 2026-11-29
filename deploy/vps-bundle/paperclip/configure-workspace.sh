#!/usr/bin/env bash
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
CFG="${PAPERCLIP_CFG_DIR:-/opt/paperclip/config}"

ENV_SECRET="${PAPERCLIP_SECRET:-}"
ENV_PUBLIC="${PUBLIC_BASE_URL:-}"
if [ -f "$ROOT/.env" ]; then
  set -a
  . "$ROOT/.env"
  set +a
fi

API="${PAPERCLIP_API_URL:-http://127.0.0.1:3100}"
KEY="${PAPERCLIP_API_KEY:-}"
SECRET="${PAPERCLIP_SECRET:-$ENV_SECRET}"
PUBLIC="${PUBLIC_BASE_URL:-$ENV_PUBLIC}"
NODE_BIN="${NODE_BIN:-/opt/node24/bin}"

mkdir -p "$CFG"
chmod 700 "$CFG"

if [ -z "$KEY" ]; then
  echo "PAPERCLIP_API_KEY is not set. On the VPS, run:"
  echo "  BROWSER=none $NODE_BIN/npx --yes paperclipai@latest auth login"
  echo "Then export PAPERCLIP_API_KEY=<board token> and rerun this script."
  exit 1
fi
if [ -z "$SECRET" ]; then
  echo "PAPERCLIP_SECRET is empty. Set it in $ROOT/.env first." >&2
  exit 1
fi

if [ -z "${COMPANY_ID:-}" ]; then read -rp "Company ID: " COMPANY_ID; fi
if [ -z "${PROJECT_ID:-}" ]; then read -rp "Project ID: " PROJECT_ID; fi

api() {
  local method="$1" path="$2" body="${3:-}"
  if [ -n "$body" ]; then
    curl -fsS -X "$method" "$API$path" \
      -H "Authorization: Bearer $KEY" \
      -H 'Content-Type: application/json' \
      -d "$body"
  else
    curl -fsS -X "$method" "$API$path" \
      -H "Authorization: Bearer $KEY" \
      -H 'Content-Type: application/json'
  fi
}

echo "== Enable Google Workspace connector flag =="
if api PATCH /api/instance/settings/experimental '{"enableGoogleWorkspaceConnector":true}' > "$CFG/experimental-settings.json"; then
  echo "enabled"
else
  echo "WARNING: could not set the flag via API; enable it in Settings → Experimental." >&2
fi

echo "== Write connection config =="
python3 - "$PUBLIC" "$SECRET" "$CFG" <<'PY'
import json, os, sys
public, secret, cfg = sys.argv[1], sys.argv[2], sys.argv[3]
connection = {
    "name": "Signal paper tools",
    "transport": "http-json-rpc",
    "url": public.rstrip("/") + "/mcp",
    "headers": {"x-paperclip-secret": secret},
    "notes": "Paste into Connectors → Connect your own MCP server. Paper-only tools."
}
with open(os.path.join(cfg, "mcp-connection.json"), "w") as f:
    json.dump(connection, f, indent=2)
os.chmod(os.path.join(cfg, "mcp-connection.json"), 0o600)
print(cfg + "/mcp-connection.json")
PY

AGENTS_MD='You are the Briefing Analyst.
Goal: give the wearer a calm, two-line brief before the next meeting.
Connections: Google Calendar (read-only), Gmail (read-only), Drive (read-only), Signal paper tools (MCP).
Steps:
1. Read the next Calendar event: title, start time, attendees.
2. Find at most two Gmail threads that need a decision or reply; do not include full message bodies.
3. Find one linked Drive doc or sheet, if present.
4. Call signal.backtest for BTC and signal.interpret with a one-line prompt.
5. Write one artifact with the meeting, mail summaries, Drive link, BTC reading and A/B/C options.
6. Call signal.notify with a maximum of 400 characters.
Rules: paper only, no trading advice, no secrets, no full message bodies.

Example note:
Next: launch review at 14:30. Two decisions pending: pricing and ship date.
BTC reading: trend up, drawdown contained. Options A/B/C ready on G2.'

echo "== Create Briefing Analyst agent =="
AGENT_PAYLOAD=$(python3 - "$AGENTS_MD" <<'PY'
import json, sys
print(json.dumps({
    "name": "Briefing Analyst",
    "role": "general",
    "title": "Briefing Analyst",
    "adapterType": "paperclip_runner",
    "runtimeConfig": {"heartbeat": {"enabled": True}},
    "budgetMonthlyCents": 2000,
    "instructionsBundle": {"files": {"AGENTS.md": sys.argv[1]}}
}))
PY
)
if api POST "/api/companies/$COMPANY_ID/agents" "$AGENT_PAYLOAD" > "$CFG/agent.json"; then
  AGENT_ID=$(python3 -c 'import json;print(json.load(open("'"$CFG"'/agent.json"))["id"])')
  echo "agent: $AGENT_ID"
else
  echo "WARNING: agent creation failed; create it manually from $CFG/agent.json payload." >&2
  AGENT_ID=""
fi

ROUTINE_ID=""
if [ -n "$AGENT_ID" ]; then
  echo "== Create weekday routine =="
  ROUTINE_PAYLOAD=$(python3 - "$AGENT_ID" "$PROJECT_ID" <<'PY'
import json, sys
agent, project = sys.argv[1], sys.argv[2]
print(json.dumps({
    "title": "Briefing Analyst — weekday brief",
    "description": "Read next Calendar event, two Gmail decisions and one Drive link; run signal.backtest and signal.interpret; write an artifact and call signal.notify.",
    "assigneeAgentId": agent,
    "projectId": project,
    "priority": "medium",
    "concurrencyPolicy": "skip_if_active",
    "catchUpPolicy": "skip_missed"
}))
PY
)
  if api POST "/api/companies/$COMPANY_ID/routines" "$ROUTINE_PAYLOAD" > "$CFG/routine.json"; then
    ROUTINE_ID=$(python3 -c 'import json;print(json.load(open("'"$CFG"'/routine.json"))["id"])')
    echo "routine: $ROUTINE_ID"
    api POST "/api/routines/$ROUTINE_ID/triggers" '{"kind":"schedule","label":"Weekday 08:30 Dubai","enabled":true,"cronExpression":"0 8 * * 1-5","timezone":"Asia/Dubai"}' > "$CFG/routine-trigger.json"
    echo "trigger: weekdays 08:30 Asia/Dubai"
  else
    echo "WARNING: routine creation failed." >&2
  fi
fi

cat > "$CFG/OPERATOR_CHECKLIST.md" <<EOF
# Workspace operator checklist

Automated:
- Experimental flag enableGoogleWorkspaceConnector attempted.
- MCP connection config written to mcp-connection.json.
- Agent id: ${AGENT_ID:-not created}
- Routine id: ${ROUTINE_ID:-not created}
- Trigger: weekday 08:30 Asia/Dubai

Manual, required:
1. Confirm the Google Workspace account is registered for Google Workspace Developer Preview. Without this, tools will not run.
2. In Paperclip open Connectors → Google Workspace. If it is missing, the experimental flag is still off.
3. Connect as the registered Workspace user. Select Gmail, Drive and Calendar; set each to Read only.
4. Complete Google consent. On the Permissions tab leave reads Allowed and keep writes Off or Ask first.
5. Open Connectors → Connect your own MCP server and paste the URL/header from mcp-connection.json.
6. Open the routine and click Run once to test. Expected result: one artifact and one Telegram note from signal.notify.

Self-hosted caveat: the Paperclip-managed Google sign-in may require Cloud enrollment. If it is not offered, either use your own Google OAuth client or use Composio/Arcade Google apps. No Google key is stored in this repository.
EOF
chmod 600 "$CFG/OPERATOR_CHECKLIST.md"

echo
echo "Done. Manual OAuth steps remain in:"
echo "  $CFG/OPERATOR_CHECKLIST.md"
