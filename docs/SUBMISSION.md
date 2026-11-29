# Submission copy

**Project name:** Signal

**Tracks:** 03 · Exchanges & Stocks (primary) and 04 · AI Assistants & Work (second) · Also eligible for Best Telegram integration

**One-line description:** A voice-first paper-trading session on Even G2: deterministic Binance backtests, AI interpretation of the numbers, and one-tap reversible paper actions.

## Problem

Market data is easy to fetch but hard to turn into a calm decision on a glasses glance. Most trading bots either dump raw prices or hallucinate advice. Signal puts a verified, read-only paper session on G2 and turns a spoken question into a short list of selectable options the wearer can act on and undo.

## Who it is for

Crypto-curious professionals and founders who want to practise a decision loop on the move — read a real price, see a reproducible backtest, ask a question in plain language, and commit a paper action with a safety window — without a wallet, keys or a phone screen.

## How it works

1. Pair the G2 with a companion page using a bot-issued six-digit code plus a four-character device suffix. State is stored per device in SQLite.
2. `SESSION` shows seeded paper positions with live Binance 24h prices, value and PnL. No account, API key or wallet is involved.
3. A tap fetches 96 public 15-minute Binance klines and computes an SMA7/25 backtest: trade count, win rate, simulated return, max drawdown and last signal. These numbers are deterministic and computed on the server.
4. The same numbers go to `deepseek/deepseek-v4.1-flash-1017` via OpenRouter with a strict-JSON prompt and validation. The model explains the backtest in one line and returns exactly three options: A paper buy, B wait, C reduce. With no key the app shows an explicit `RULES` badge and a deterministic reading instead; the model never invents prices or returns.
5. The G2 screen shows `AI READING (0.60) RULES` (or `AI` with a live key), the three labelled options, and `PAPER ONLY · NOT ADVICE`. Swipe to cycle A/B/C; tap to confirm a paper order with price and quantity.
6. A paper order updates the ledger and sends a receipt to Telegram. For three seconds a tap cancels it, restores the previous position and sends `PAPER CANCELLED`. No real trade can be placed.
7. Alerts can be armed from the backend/demo; triggered moves notify Telegram and show in the long-press digest. A long press also starts a voice command such as "backtest ETH and give me options", which reruns steps 3–4 for the spoken symbol.
8. The earlier Telegram attention filter remains in the same app: mentions, replies, decisions and ticker messages become `why:` cards with AI/template drafts, a live price line, send and three-second undo. This is the Telegram integration layer, not the primary track.
9. The backend also exposes an authenticated MCP tool set (session, backtest, interpret, paper order, undo, alert, notify) for a Paperclip agent organization running on the same VPS under a separate Node 24 runtime. Paperclip supplies goals, skills, budgets and an audit trail for the AI work without changing the G2 flow. An optional Workspace agent can combine Calendar, Gmail and Drive context with a Signal backtest; Workspace access is user-authorized in Paperclip with the built-in connector enabled experimentally, and no Google credentials are stored in the project.

## Safety and privacy

- **Paper only:** Binance public REST is read-only; no account, API key, wallet, custody or exchange order is used. Every options screen says `PAPER ONLY · NOT ADVICE`.
- **No fabricated numbers:** the LLM receives only server-computed metrics and returns validated JSON; invalid or failed responses fall back to deterministic rules, clearly badged `RULES`.
- **Reversible:** every paper order has a three-second undo that restores the position and notifies Telegram.
- **Scoped and local:** device tokens scope SQLite state; pairing needs both a bot code and a device suffix; API keys and bot tokens stay on the backend.
- **No account scraping:** the Telegram bot reads only groups/channels it was explicitly added to; `deleteMessage` covers the message-undo path.
- **Honest demo:** the recorded video shows the `RULES` fallback because no live OpenRouter key was available; the `AI` path is covered by a stubbed HTTP test.

## Links and assets

- Project homepage: https://g2.mimi.money — deployed from `deploy/vps-bundle/site/`
- Logo: `docs/brand/signal-logo-512.png` (512×512; transparent variant `docs/brand/signal-logo-512-transparent.png`)
- Repository: https://github.com/mimimoneydev/signal-even-g2
- **New full demo (2:35, Full HD, male narration):** `docs/futures-video/signal-paperclip-workspace-g2-demo.mp4` — current project with the G2 simulator, Paperclip + Google Workspace orchestration, Telegram, and the three live `mimi.money` URLs. Transcript: `docs/futures-video/signal-paperclip-workspace-transcript.txt`.
- Demo video (≤3 min): https://github.com/mimimoneydev/signal-even-g2/releases/download/v0.2.0/signal-futures-g2-demo.mp4 — 96-second captioned simulator recording labeled "Signal Futures"; local copy `docs/futures-video/signal-futures-g2-demo.mp4`
- Text transcript: https://github.com/mimimoneydev/signal-even-g2/releases/download/v0.2.0/signal-futures-transcript.txt
- Earlier 70-second cut: https://github.com/mimimoneydev/signal-even-g2/releases/download/v0.1.0/signal-demo.mp4
- Storyboard: `docs/DEMO_SCRIPT.md`
- Test report: `docs/TEST_REPORT.md`
- Feature requests: `docs/FEATURE_REQUESTS.md`
- Packaged build for judges: `apps/signal-g2/signal-production.ehpk` with whitelist `https://signal.mimi.money`; `signal.ehpk` remains the local simulator build

## What existed before Nov 23

Official Even Hub SDK, simulator, CLI and minimal template; Telegram Bot API; OpenRouter API; Binance public REST API. All application code — filtering and ranking, market detection and quote caching, deterministic backtest, AI interpreter and fallback, paper ledger and undo, alerts, pairing, voice/demo transcript channel, simulator automation and documentation — was written for this hackathon.
