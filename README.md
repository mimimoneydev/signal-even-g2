# Signal for Even G2

A voice-first paper-trading session on smart glasses: a deterministic Binance backtest, an AI reading of the numbers, and a one-tap reversible paper action. Telegram carries the options, alerts, orders and cancellations.

**Tracks:** 03 Exchanges & Stocks (primary) · 04 AI Assistants & Work (second) · **Also eligible:** Best Telegram integration
**Hackathon:** [Heads Up: Even Realities](https://dorahacks.io/hackathon/even-realities/detail)
**Submission:** [source](https://github.com/mimimoneydev/signal-even-g2) · [captioned demo](https://github.com/mimimoneydev/signal-even-g2/releases/download/v0.2.0/signal-futures-g2-demo.mp4) · [transcript](https://github.com/mimimoneydev/signal-even-g2/releases/download/v0.2.0/signal-futures-transcript.txt)

---

## Quick start (mock mode — no credentials, no glasses)

```bash
npm install
npm run dev          # backend :8787 + Vite app :5173
npm run simulate     # Even Hub simulator, automation API on :9898
npm run demo         # drives the whole flow, writes docs/demo-frames/*.png
```

The demo starts on the paper session. Pairing uses a six-digit bot code plus a four-character device suffix; in mock mode `POST /api/demo/pair` can pair instantly. From there: **tap** → backtest → **tap** → AI options → **tap** → paper order → **tap** → cancelled. Hold for the alert digest, or use a voice command to jump straight to options for another symbol.

## Real Telegram mode

1. Create a bot with @BotFather; copy its token.
2. Copy `.env.example` to `.env` and set:
   - `TELEGRAM_MODE=real`
   - `TELEGRAM_BOT_TOKEN=...`
   - `TELEGRAM_WEBHOOK_SECRET=...` (a random string you choose)
   - `TELEGRAM_ME_HANDLE=your_username`
   - optional `TELEGRAM_CHAT_IDS=...` to restrict watched chats
   - optional `OPENROUTER_API_KEY=...` to make the backtest reading genuinely AI-generated; without a key the deterministic `RULES` reading is used automatically
   - optional `STT_API_KEY=...` for live microphone transcription
   - optional `SIGNAL_DB=...` (default `server/data/signal.sqlite`)
3. Expose the backend publicly and register the webhook:

   ```bash
   curl -X POST "https://api.telegram.org/bot<TOKEN>/setWebhook" \
     -H 'Content-Type: application/json' \
     -d '{"url":"https://<your-host>/api/telegram/webhook","secret_token":"<TELEGRAM_WEBHOOK_SECRET>"}'
   ```

4. Add the bot to your work groups/channels and send `/pair`. Enter the code and the device suffix shown on G2 on the companion page.
5. In `apps/signal-g2/app.json`, replace the `network` whitelist origin `http://localhost:8787` with your deployed backend URL, then `npm run pack -w apps/signal-g2`.
6. Install `apps/signal-g2/signal.ehpk` through the Even developer portal, pair G2, and launch Signal.

**Scope:** the bot reads only groups/channels it was added to. In real mode Telegram delivers Signal's option summaries, alerts, paper-order receipts and cancellations; it also supplies the original triage messages that open the message cards. Natural-language trading commands are demonstrated through the mic/transcript channel, not parsed from Telegram chat text.

## What it does

| Feature | Where to see it |
|---|---|
| Paper exchange session | `SESSION 1/3` with live Binance prices, qty, value and PnL per position; `down` cycles positions. |
| Deterministic backtest | `BT 15m BTC 96c` → 96 public klines, SMA7/25 crossover, trades, win rate, simulated return, max drawdown and last signal. The LLM never invents these numbers. |
| AI reading with fallback | `AI READING (0.60) RULES` without a key; with `OPENROUTER_API_KEY` the badge becomes `AI` and the reading comes from `deepseek/deepseek-v4.1-flash-1017` via OpenRouter, validated as strict JSON. |
| Three selectable options | A paper buy, B wait, C reduce. `down` cycles; the chosen option is confirmed with price and quantity. |
| Reversible paper action | `PAPER ORDER SENT` offers `tap=UNDO (3s)`; undo restores the previous position and sends `PAPER CANCELLED` to Telegram. No wallet, keys or real orders. |
| Price alerts | Arm `SOL below 3%` from the demo/backend; triggered alerts notify Telegram and appear in the hold-for-digest screen. |
| Voice commands | Hold and say e.g. `backtest ETH and give me options`; the transcript is interpreted back into a symbol and a fresh backtest/options pair. |
| Message triage (kept from v1) | `why:` cards for mentions, replies and decisions, AI/template drafts, live Binance price lines, send and three-second undo. |
| Pairing and persistence | Code + device suffix, per-device tokens, SQLite-backed sessions, positions, interpretations, orders, alerts, messages and outbox. |

## Architecture

```
Binance public REST (klines + 24h quotes)
                 │
                 ▼
Express backend ── SQLite (devices, session, interpretations, orders, alerts, messages, outbox)
                 ├── backtest: SMA7/25 over 96 × 15m candles → deterministic metrics
                 ├── interpreter: DeepSeek V4.1 Flash via OpenRouter → validated JSON, RULES fallback
                 ├── paper ledger: choose option → order → 3s undo → position restored
                 ├── Telegram adapter: options/alerts/receipts + pairing + triage messages
                 └── WS/HTTP per device ──▶ G2 plugin
                                             one 576×288 monochrome text container
                                             tap / swipe / long press / ring
```

- `server/` — Express + `ws`, SQLite via built-in `node:sqlite`, backtest, interpreter, paper store, mock/real Telegram adapters.
- `apps/signal-g2/` — Vite + TypeScript Even Hub SDK 0.0.16 plugin.
- `scripts/demo.ts` — simulator automation and seven-frame capture.
- `docs/` — demo storyboard and video, submission copy, feature requests, test report.

## Controls on G2

| Gesture | Session | Backtest | AI options | Paper order |
|---|---|---|---|---|
| Tap | Run backtest | Open AI reading | Send paper option | Undo within 3 s, then session |
| Ring tap | Run backtest | Open AI reading | Send paper option | Undo within 3 s |
| Swipe down | Next position | — | Next option (A/B/C) | — |
| Swipe up | — | Back to session | Back to session | — |
| Long press | Voice command / digest | Voice / digest | Voice / digest | Voice / digest |
| Double tap | Exit app | Exit app | Exit app | Exit app |

## Verification status

- **36 automated tests pass** (29 backend, 7 frontend), including deterministic backtest, AI JSON parsing and rules fallback, paper order/undo, alerts, Binance quotes and screen layout.
- **96-second captioned demo:** `docs/futures-video/signal-futures-g2-demo.mp4` with a timestamped text transcript at `docs/futures-video/signal-futures-transcript.txt`; the shorter first cut remains `docs/demo-video/signal-demo.mp4`.
- The demo shows the honest `RULES` fallback because no live OpenRouter key was available; the `AI` path is covered by a stubbed HTTP test.
- End-to-end demo verified: session → backtest → options → Telegram delivery → paper order → undo → alert → voice command.
- SQLite state verified to survive a backend restart; per-device message IDs are scoped.
- **Not verified here:** live Telegram credentials/webhook, live OpenRouter key, real G2 hardware, real ring input, and live mic STT (the simulator has no voice injection endpoint, so the demo uses a backend transcript). See `docs/TEST_REPORT.md`.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Backend + Vite together |
| `npm run simulate` | Even Hub simulator |
| `npm run demo` | Short automated demo + screenshots |
| `npm run demo:futures` | Longer-hold demo used for the captioned Signal Futures video |
| `npm test` | All unit/integration tests |
| `npm run build` | Type-check + production builds |
| `npm run pack -w apps/signal-g2` | Create `signal.ehpk` |
