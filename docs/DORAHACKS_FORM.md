# DoraHacks form copy — Signal

The live build page presents a human-verification challenge, so the exact on-screen field labels could not be inspected. The blocks below match every item in the official submission rules: public repository, demo video up to 3 minutes, a short description covering problem / who it is for / how it works / track, plus optional feature requests and a packaged `.ehpk`. If a field label differs, paste the matching block into the closest field.

---

## Build name

```text
Signal
```

## Tagline / one-line description

```text
A voice-first paper-trading session on Even G2: deterministic Binance backtests, AI interpretation of the numbers, and one-tap reversible paper actions.
```

## Tracks

```text
Primary track: 03 · Exchanges & Stocks
Second track: 04 · AI Assistants & Work
Special prize: Best Telegram integration
```

## Main description

```text
Signal turns market data into a calm, reversible decision on Even G2.

Problem: Market prices are easy to fetch but hard to turn into a decision during a glasses glance. Most trading bots either dump raw numbers or invent advice. Signal shows a verified, read-only paper-trading session and turns a spoken question into three selectable options the wearer can act on and undo.

Who it is for: Crypto-curious professionals and founders who want to practise a decision loop on the move: read a real price, see a reproducible backtest, ask a question in plain language, and commit a paper action with a safety window, without a wallet, keys or a phone screen.

How it works:
1. Pair the G2 through a companion page using a bot-issued six-digit code plus a four-character device suffix. State is scoped per device in SQLite.
2. The SESSION screen shows paper positions with live Binance 24-hour prices, value and PnL. No exchange account, API key or wallet is involved.
3. A tap fetches 96 public 15-minute Binance candles and computes an SMA7/25 backtest: trade count, win rate, simulated return, max drawdown and last signal. These numbers are deterministic and computed on the server.
4. The same numbers are passed to DeepSeek V4.1 Flash via OpenRouter with a strict-JSON prompt and validation. The model explains the backtest in one line and returns exactly three options: A paper buy, B wait, C reduce. With no key, the app shows an explicit RULES badge and a deterministic reading instead. The model never invents prices or returns.
5. The G2 screen shows the reading, confidence, the three labelled options and PAPER ONLY · NOT ADVICE. Swipe to cycle A/B/C; tap to confirm a paper order with price and quantity.
6. A paper order updates the ledger and sends a receipt to Telegram. For three seconds a tap cancels it, restores the previous position and sends PAPER CANCELLED. No real trade can be placed.
7. Price alerts can be armed from the backend; triggered moves notify Telegram and appear in the long-press digest. A long press also starts a voice command such as 'backtest ETH and give me options', which reruns the backtest and interpretation for the spoken symbol.
8. The earlier Telegram attention filter remains in the same app: mentions, replies, decisions and ticker messages become why: cards with AI/template drafts, a live price line, send and three-second undo.

Why it fits both tracks: Binance public data, a paper session, PnL, alerts and reversible actions are the core of the Exchanges & Stocks entry. The OpenRouter interpreter, strict JSON validation, fallback ladder and voice-command loop are the core of the AI Assistants & Work entry. Telegram carries the option summaries, alerts, receipts and cancellations.

Safety: All trading is paper-only. Binance REST is read-only; there are no exchange keys, wallets, custody or real orders. Every options screen states PAPER ONLY · NOT ADVICE. Invalid or failed AI responses fall back to deterministic rules and are badged RULES. Device tokens scope SQLite state, and pairing requires both a bot code and a device suffix. The Telegram bot only reads groups/channels it was explicitly added to.
```

## Problem (if a separate field)

```text
Market prices are easy to fetch but hard to turn into a decision during a glasses glance. Most trading bots either dump raw numbers or invent advice. Signal shows a verified, read-only paper-trading session and turns a spoken question into three selectable options the wearer can act on and undo.
```

## Who it is for (if a separate field)

```text
Crypto-curious professionals and founders who want to practise a decision loop on the move: read a real price, see a reproducible backtest, ask a question in plain language, and commit a paper action with a safety window, without a wallet, keys or a phone screen.
```

## How it works (if a separate field)

```text
Pair on G2 with a six-digit bot code and device suffix. The SESSION screen shows live Binance prices, paper positions and PnL. A tap computes a deterministic SMA7/25 backtest over 96 public 15-minute candles. DeepSeek V4.1 Flash via OpenRouter interprets only those computed numbers and returns strict JSON with three options, or a clearly badged RULES fallback when no key is set. Select an option and tap to send a paper order; a three-second undo restores the position and notifies Telegram. Price alerts and a Telegram attention filter with why: cards, drafts and undo are also included. Long press for voice commands and the digest.
```

## Public repository URL

```text
https://github.com/mimimoneydev/signal-even-g2
```

## Demo video URL (use the new 2:35 Full HD narrated video)

Upload `docs/futures-video/signal-paperclip-workspace-g2-demo.mp4` to a GitHub release and paste its public URL here. Local transcript: `docs/futures-video/signal-paperclip-workspace-transcript.txt`.

```text
[PASTE PUBLIC URL FOR signal-paperclip-workspace-g2-demo.mp4]
```

Earlier 96-second cut:

```text
https://github.com/mimimoneydev/signal-even-g2/releases/download/v0.1.0/signal-demo.mp4
```

## Packaged build (optional upload field)

Use the production package with the live HTTPS whitelist:

```text
apps/signal-g2/signal-production.ehpk
```

Local file: `/Users/mike/Desktop/Hackathons/Heads Up - Even Realities/code/apps/signal-g2/signal-production.ehpk`

`signal.ehpk` remains the local simulator package with `http://localhost:8787`.

## Feature requests (optional field)

```text
1. Telegram Bot API: expose a 'needs response' signal. A requires_response flag or first-class mention/reply scope on webhook updates would remove heuristic filtering and improve accuracy.

2. Telegram Bot API: richer channel context for bots. Reading a channel's recent thread or the message a reply references requires extra calls and bot admin rights. A single context object on updates would make glanceable digests reliable.

3. Telegram Mini Apps: a bridge from Mini App to Even Hub plugin. Pairing currently requires a separate companion page. A documented deep-link/token handoff from a Mini App into a plugin WebView would remove a step for every user.

4. Even Hub SDK: voice injection in the simulator. The simulator can select a microphone input device but cannot inject a PCM or transcript event through the automation API. A /api/voice endpoint would let developers record deterministic voice demos without hardware.

5. Even Hub SDK: foreground-safe alert events. Plugins cannot notify when switched away. A narrow, user-approved one-card alert channel for high-priority messages would let glanceable apps surface urgent items without becoming noisy.
```

## What existed before Nov 23

```text
Official Even Hub SDK, simulator, CLI and minimal template; Telegram Bot API; OpenRouter API; Binance public REST API. All application code — filtering and ranking, market detection and quote caching, deterministic backtest, AI interpreter and fallback, paper ledger and undo, alerts, pairing, voice/demo transcript channel, simulator automation and documentation — was written for this hackathon.
```

## Team details

```text
Team name: [YOUR TEAM NAME]
Team members: [YOUR NAME]
```

## How did you hear about this hackathon (if present)

```text
[Fill this in if you are claiming a community partner award; otherwise leave the default.]
```

---

## Before clicking submit

- [ ] Build name: Signal
- [ ] Tracks: 03 primary, 04 second; Best Telegram if a separate option
- [ ] Repo URL pasted and public
- [ ] New 2:35 Full HD narrated demo uploaded publicly and URL pasted (under the 3-minute limit)
- [ ] Main description pasted
- [ ] Feature requests pasted if the optional field exists
- [ ] `signal-production.ehpk` uploaded if the optional field exists (live whitelist, not localhost)
- [ ] Team details filled
- [ ] Submit before Nov 29, 23:59 Dubai / 19:59 UTC
