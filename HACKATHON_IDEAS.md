# Heads Up: Even Realities Hackathon — Three Winning Concepts

Prepared: 2026-11-18 · Workspace: `code/`
Source brief: https://dorahacks.io/hackathon/even-realities/detail
Platform docs: https://hub.evenrealities.com/docs/get-started/overview · Catalogue: https://hub.evenrealities.com/catalogue

---

## 1. What we are actually competing for

**Event:** Heads Up: Even Realities Hackathon by TVM Ventures & Daos Hub (online, worldwide, teams of 1–4).

### Timeline (Dubai time, GMT+4)

| Date | Milestone |
|---|---|
| Nov 18 | Registration opens (today) |
| Nov 23, 12:00 | Kickoff + Even Realities tech briefing, build starts |
| Nov 29, 23:59 | Submission deadline |
| Nov 30 – Dec 1 | Judging, finalists announced |
| Dec 3, 14:00–18:00 | Demo Day + awards, Daos Hub, Dubai (remote demo allowed) |

### Prizes

| Award | Cash | Glasses |
|---|---|---|
| **Grand Prize** | **$2,000 USDT** | 2 pairs of G2 |
| 1st place, each of 4 tracks | $1,250 USDT | 1–2 pairs |
| 2nd place, each of 4 tracks | $375 USDT | — |
| Best Telegram integration (any track) | $1,000 USDT | — |
| Community Partner Award | $500 USDT | — |

Up to 10 pairs of G2 total. Finalists also get a fast-track pitch to TVM Ventures and partner VCs, a Demo Day slot, and merch. Cash paid in USDT within 7 days of Demo Day. **A project can win only one cash prize** — so a Telegram project that wins both a track and the special prize receives the larger single award, but it has two routes to the podium.

### Judging criteria (weights)

1. **Usefulness on G2 — 30%.** Real everyday moment, glanceable, hands-free.
2. **Read and write — 25%.** Act in seconds: short phrase, one tap, ring; smart defaults / AI drafts instead of long dictation. Explicitly "what we judge first."
3. **Technical execution — 20%.** End-to-end, reliable, clean code.
4. **UX for display and voice — 15%.** Clear on 576×288 monochrome, natural by voice.
5. **Business potential and safety — 10%.** Real demand, careful with data and money.

### Track rules

- Pick **one** track; use only the apps listed in it.
- **01 Messaging & News:** Telegram (accounts, bots, channels, Mini Apps), Discord, Slack.
- **02 Crypto & DeFi:** Gram Wallet, Polymarket, Hyperliquid, Trust Wallet.
- **03 Exchanges & Stocks:** Binance, OKX, Bybit, Coinbase, Interactive Brokers.
- **04 AI Assistants & Work:** Claude, ChatGPT, OpenRouter, Notion, Google Workspace.
- Special prize: best Telegram integration, open to any track.

### Submission requirements

Public GitHub/GitLab repo with setup README · demo video ≤3 min (simulator or device) · problem/user/how-it-works/track description · up to 5 feature requests for the APIs used · optional `.ehpk`. Open-source libraries and APIs allowed; disclose anything that existed before Nov 23. Testnet/paper/read-only for money demos, no custody, no committed secrets.

---

## 2. Platform reality check (this shapes the design)

**Hardware:** 576×288 per eye, 16-level monochrome green; 4-mic array (16 kHz, signed 16-bit LE mono); touchpads on both temples; optional R1 ring; **no camera, no speaker**.

**App model:** a web app (HTML/CSS/JS/TS, Vite/React fine) in the phone WebView; Even Hub SDK bridges to G2 over BLE. Only one app visible at a time; no push notifications when switched away; no reading other apps' notifications; bring your own STT; backend required (whitelist full origins in `app.json` **and** satisfy CORS); Google sign-in fails in the WebView; never ship API keys.

**SDK specifics (verified):**
- `@evenrealities/even_hub_sdk@0.0.16`; `@evenrealities/evenhub-simulator@0.9.5`; `@evenrealities/evenhub-cli@0.2.0`. Await `waitForEvenAppBridge()` before any call.
- Containers are absolute pixels: text, list, image, menu. Max 12 total (≤4 images), **exactly one `isEventCapture: 1`**. Full screen holds roughly 400–500 characters; no custom fonts, no emoji, no CSS layout. Use `textContainerUpgrade` for flicker-free updates.
- Events via `bridge.onEvenHubEvent`: `CLICK_EVENT=0`, `SCROLL_TOP_EVENT=1`, `SCROLL_BOTTOM_EVENT=2`, `DOUBLE_CLICK_EVENT=3`, `LONG_PRESS_EVENT=9`, `LONG_PRESS_RELEASE_EVENT=10`; `eventSource` distinguishes glasses vs ring. **Gotcha:** protobuf drops the zero, so a tap may have no `eventType` — always default it to `CLICK_EVENT` inside the event envelope.
- Audio: `bridge.audioControl(true, AudioInputSource.Glasses)`, PCM arrives as `event.audioEvent.audioPcm` in 100 ms / 3,200-byte chunks. Simulator can select an input device but **has no voice-injection endpoint**.
- Simulator automation: `evenhub-simulator http://localhost:5173 --automation-port 9898`, then `POST /api/input` with `up|down|click|double_click|long_press|...`; screenshots at `GET /api/screenshot/glasses`.

**Demo implication:** because the simulator cannot inject speech, every idea below includes a **demo-mode transcript picker** (tap through canned phrases) so the 3-minute video can still show the complete voice → draft → confirm → write loop. On real hardware the same code path uses the mic.

**Catalogue gap check:** generic *Messages*, *Live News*, *OcuClaw*, *IRIS*, and note apps already exist. No crypto/trading plugin appears in the catalogue. Therefore a generic feed, a generic weather/news ticker, or "ask the AI anything" will look derivative; the winning angle must be **a filtered attention layer + a confirmed action**.

---

## 3. API feasibility (what will actually work in 7 days)

| Integration | Verdict | Why |
|---|---|---|
| Telegram Bot API | **Build** | Instant bot token, no user login, webhook/`getUpdates`, `sendMessage`. Limitation: a bot reads only chats it is added to, never personal DMs/history. |
| Hyperliquid testnet | **Build** | Public docs + faucet + test USDC + official TS SDK; `clearinghouseState` and order placement via EIP-712 signing on the backend. |
| Notion internal integration | **Build** | Secret token, no OAuth for your own workspace; query DBs, create/update pages. |
| Claude / OpenRouter | **Build** | Server-side key, instant, OpenAI-compatible fallback via OpenRouter for demo reliability. |
| Slack / Discord | Backup | Bot token works; needs workspace install + Discord Message Content intent. |
| Polymarket | Risky | Real pUSD, wallet signing + allowances; doable with $1–10 but no clean faucet flow. |
| Binance testnet | Backup | Testnet keys + fake funds, but geo-blocks on cloud IPs. |
| Gram Wallet / Trust Wallet | **Skip** | No public hosted trading API (Trust has only local Wallet Core signing). |
| Interactive Brokers | **Skip** | Proprietary socket API, needs approved account + always-on IB Gateway + market data subscriptions. |
| Google Workspace (Gmail/Calendar) | **Skip** | User-data OAuth consent fails inside the WebView; service accounts only work for an org you own. |

An LLM call used for classification/drafting is treated as a **feature of our backend**, not as a second integrated app — the only source service in a track remains the one listed in that track. This matters for the "use only apps listed in your track" rule.

---

# 4. THE THREE CONCEPTS

## IDEA A — SIGNAL: Telegram triage you can answer with a glance

**Track:** 01 Messaging & News · **Also eligible:** Best Telegram integration ($1,000)
**One-liner:** *Only the messages that actually need you — with a one-tap, AI-drafted reply.*

### The moment it owns
You are in a meeting, cooking, or on a call. Telegram has 400 unread messages. Three of them need *you*: an @mention, a reply to your question, and a decision from your channel. You do not want the whole feed; you want those three and the ability to answer without unlocking your phone.

### User flow on G2
1. **Pair once:** add `@SignalGlanceBot` to the chosen work groups/channels; `/pair` issues a code; enter it on a normal browser companion page (no WebView login).
2. Bot webhook → backend filters and ranks messages: direct @mention, reply-to-you, assigned question, watchlist keywords in chosen channels. Dedupe and cap at 5.
3. **Glasses card:** `2 NEED YOU` → `@ana · "can we ship Fri?" · #launch` — one item per screen, swipe down for the next.
4. Tap → AI-drafted one-line reply appears as a confirm card (`"Yes — Friday works. I'll push the build."`). **Tap again or ring tap = send** via `sendMessage`. Swipe up = dismiss/snooze. Voice shortcut: say "tomorrow" / "yes" / "ask me later" to pick the draft variant.
5. Long press = short digest of the selected channels ("3 new in #alpha, 1 decision needed").
6. Sent receipt flashes on the glasses; state persists in `localStorage`.

### Screens (each <90 characters)
```
IDLE        2 NEED YOU             DRAFT       @ana · reply             SENT       ✓ sent 14:32
            @ana · can we ship      → "Yes — Friday works."            → swipe for next
            Fri? · #launch            tap / ring = send
            ▼ next                  ▼ edit with voice
```

### What I will code
- `apps/signal-g2/` — Vite + TypeScript, minimal Even Hub template, 3 stacked text containers, event router with the missing-`eventType` fix.
- `server/` — Node/Express + Telegram Bot API webhook, SQLite-ish JSON store of pending items, filter/scoring module, draft generator (OpenRouter with Claude fallback), `sendMessage` endpoint.
- Shared: pairing-code state machine, WS (with polling fallback) from backend to WebView, demo-mode transcript picker, simulator automation script for the video, README + 5 API feature requests.
- **Acceptance:** from a cold simulator start, a seeded Telegram message reaches the glasses in <3 s; draft → tap → `sendMessage` → receipt works end to end; no secret in the bundle.

### Build plan (6 days)
D1 scaffold + bridge + gestures · D2 Telegram bot/pairing/filter · D3 drafts + confirm state machine · D4 mic → STT path and demo-mode phrases · D5 glanceable UX + README · D6 video + `.ehpk` + submission.

### Risks & mitigations
Bot cannot read personal chats → explicitly position as **work-group/channel triage** (also the brief's own example). Track 1 is likely the most crowded → the "attention filter + send" loop, not a message list, is the differentiator. LLM is our backend feature, Telegram is the only integrated app → rule-safe.

### Estimated odds
| Grand Prize | 1st in Track 1 | Best Telegram | Any cash |
|---|---|---|---|
| **~22%** | ~32% | ~35% | ~45% |

*Rationale:* maximum alignment with the 30% usefulness + 25% read/write criteria and two prize routes; discounted for a likely crowded track and the bot's inability to see personal chats.

---

## IDEA B — GUARDRAIL: position risk with a one-tap, testnet-safe action

**Track:** 02 Crypto & DeFi
**One-liner:** *See the one position that is actually at risk — and cut it with a confirmed ring tap, on testnet.*

### The moment it owns
A trader is away from the desk with an open perps position. They need one number — how close to liquidation — and one safe action ("close half") without opening an exchange app and typing an order. The brief literally calls out "check an open position" and "place a testnet order by voice and confirm with one tap."

### User flow on G2
1. Backend holds one Hyperliquid **testnet** wallet (faucet-funded) and polls `clearinghouseState` / subscribes to WS fills. Local dev config seeds a demo position.
2. **Glasses card (while app is open):** `ETH-PERP  +4.2% / size 2.0 / liq −38% / funding +0.01%`. Swipe down for next position. If liquidation distance drops below the chosen threshold, the card flips to `⚠ LIQ DIST 8%` — the app's live-data superpower versus a static ticker.
3. Tap → action menu (close 25% / 50% / full, set stop). Voice: *"close half ETH"* → backend parses to a structured order preview.
4. **Confirm card:** `CLOSE 50% ETH-PERP · mkt · ~$2,410 · tap/ring = CONFIRM`. Nothing executes until the second deliberate input.
5. Backend signs EIP-712 and posts the testnet order; receipt shows `✓ filled @ $2,412 · PnL +$63`. Audit log written; no user funds, no custody, no advice.

### Screens
```
IDLE      ETH-PERP +4.2%            RISK      ⚠ LIQ DIST 8%             CONFIRM   CLOSE 50% ETH-PERP
          size 2.0 · liq -38%        ETH-PERP · tap to act             mkt ~$2,410 · 2nd tap = GO
          ▼ next position           ▼ action menu                     ▼ cancel
```

### What I will code
- `apps/guardrail-g2/` — Vite + TS + SDK, text containers + menu container, brightness `━ █▁` risk bar, confirm state machine.
- `server/` — Hyperliquid TS SDK against `api.hyperliquid-testnet.xyz`, WS fill subscription, EIP-712 signing with a testnet private key from env, order-preview builder, optional OpenRouter command parser, audit log.
- Hard safety gates: testnet base URL asserted at boot, read-only default, two-step confirmation, keys server-side only, `.gitignore` for `.env`.
- **Acceptance:** seeded position appears in <2 s; "close half" → preview → ring tap → verified testnet fill with receipt; wrong environment refuses to start.

### Build plan
D1 SDK scaffold + gesture/menu test · D2 read positions + WS · D3 order preview + testnet signing · D4 voice parse + demo transcript picker · D5 risk visuals + safety/README · D6 video + submission.

### Risks & mitigations
No notifications when the app is in the background → clearly demo "during a trading session, while the app is open." Testnet faucet latency → seed early. EIP-712 and order sizing are the hardest code → keep to market orders and fixed fractions. "Money safety" scrutiny → testnet-only banner in video and README.

### Estimated odds
| Grand Prize | 1st in Track 2 | Any cash |
|---|---|---|
| **~20%** | ~30% | ~34% |

*Rationale:* strongest "read and write" and technical-execution story, and the judges are crypto investors; discounted because usefulness is narrower (traders only) and the field will contain many crypto apps.

---

## IDEA C — PREP: the brief and the follow-up, before the meeting starts

**Track:** 04 AI Assistants & Work
**One-liner:** *Two minutes before your next meeting: the three things you need, plus one tap to log what you promised.*

### The moment it owns
You are walking into a 1:1. You want the last decisions, the open action items, and the agenda — not a generic chatbot. Then, right after the meeting, you want to capture "send pricing to Ana by Friday" without pulling out your phone. Google Calendar/Gmail OAuth is impossible in this WebView, so meeting metadata lives in a Notion database the user already owns.

### User flow on G2
1. Notion integration token (internal integration, no OAuth) reads a `Meetings` DB with next meeting time, attendees, agenda bullets, and linked `Actions` DB.
2. While the app is open, backend checks every 30 s. At T−15 min the glasses show the brief automatically: `1:1 ANA · 14:30 / 3 bullets`. Swipe for "last decisions", then "open promises due".
3. Voice: *"send pricing to Ana by Friday"* → Claude/OpenRouter extracts task, person, due date → confirm card → **ring tap writes a new row to Notion Actions** → `✓ logged`.
4. Swipe + tap marks an existing action done. Long press reads the next meeting's brief.
5. Everything is private by default: only the user's own Notion workspace, token server-side, no message content stored beyond the session.

### Screens
```
IDLE      NEXT · 14:30                 DRAFT     NEW ACTION             SENT      ✓ logged to Notion
          1:1 Ana · 3 bullets          "Send pricing to Ana"          → swipe = mark done
          ▼ decisions · promises       due Fri · tap/ring = save
```

### What I will code
- `apps/prep-g2/` — Vite + TS + SDK, 3 text containers, auto-refresh brief, confirm state machine.
- `server/` — Notion API client (query Meetings, create Actions, patch done), OpenRouter/Claude structured extraction with strict JSON schema + fallback, polling scheduler, session cache.
- Demo workspace with seeded Notion DB + scripted "T−15 min" clock for the video; demo-mode transcript picker.
- **Acceptance:** brief appears on schedule; voice phrase → structured preview → ring tap → new Notion row; offline/failure shows a clear retry card rather than a blank screen.

### Build plan
D1 SDK scaffold + Notion token and seed DB · D2 brief reader + auto-show · D3 extraction → confirm → write · D4 mic/demo phrases + mark-done · D5 UX + README · D6 video + submission.

### Risks & mitigations
No Google Calendar → meeting times in Notion, explained as a deliberate privacy-first choice. Track 4 has strong incumbents (*OcuClaw*, *IRIS*, *Thought Partner*) → win by being **time-triggered and single-purpose**, not a general assistant. The usefulness is broad but the "write" is less visceral than sending a message or placing an order → extra polish on the confirm/receipt loop.

### Estimated odds
| Grand Prize | 1st in Track 4 | Any cash |
|---|---|---|
| **~15%** | ~25% | ~28% |

*Rationale:* fastest to a reliable build and broadly useful, but the most crowded concept space and the weakest demo "wow" of the three.

---

## 5. Side-by-side scorecard

Scored against the published judging criteria, out of the maximum weight.

| Criterion (weight) | A · SIGNAL | B · GUARDRAIL | C · PREP |
|---|---|---|---|
| Usefulness on G2 (30) | **27** | 24 | 26 |
| Read and write (25) | 23 | **24** | 21 |
| Technical execution (20) | 17 | **19** | 16 |
| Display & voice UX (15) | 14 | 13 | **14** |
| Business & safety (10) | **9** | 9 | 8 |
| **Total / 100** | **90** | **89** | **85** |
| Build difficulty (1=easy) | 3 | **4** | **2** |
| Prize routes | Track 1 + Telegram special | Track 2 | Track 4 |
| Demo "wow" in 3 min | High | **Very high** | Medium |
| Grand Prize odds | **22%** | 20% | 15% |

Odds are judgement calls based on criterion fit, competitive density, and demo risk — not statistical guarantees.

## 6. My recommendation

**Build A · SIGNAL.** It has the best expected value: highest criterion score, two paths to cash, the most universal everyday moment, and a demo that shows a complete read → draft → send loop with real Telegram messages. It is also the idea where the "Best Telegram integration" special prize rewards the exact same work.

**If you want the most technically impressive demo, pick B · GUARDRAIL** — a verified testnet fill triggered by a ring tap is the single most memorable 30 seconds in a Demo Day video, and the judging panel is VC-heavy.

**If you want the safest, fastest path to a polished submission, pick C · PREP.**

All three are buildable inside Nov 23–29 with the free simulator and no glasses. Tell me which letter to build and I will implement it end to end (app + backend + demo script + README + submission assets).
