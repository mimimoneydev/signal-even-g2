# Test report — Signal G2 (03 Exchanges & Stocks primary + 04 AI Assistants & Work second)

Date: 2026-11-26 · Environment: macOS, Node 22.22.2, npm 10.9.7, Even SDK 0.0.16, simulator 0.9.5, CLI 0.2.0, built-in `node:sqlite`, Binance public REST API.

## What passed

| Check | Result |
|---|---|
| Backend tests | **29/29 pass** (`server/test/`, 7 files) |
| Frontend tests | **7/7 pass** (`apps/signal-g2/test/`, 2 files) |
| TypeScript type-check, both workspaces | pass |
| Production Vite build | pass |
| `evenhub pack` | pass — `signal.ehpk` regenerated after the final screen edits |
| Simulator bridge, automation API, screenshots | pass |
| Paper session with live Binance quotes and PnL | pass (`00-session.png`) |
| Deterministic SMA7/25 backtest over 96 × 15m klines | pass — repeat runs return identical metrics (`01-backtest.png`) |
| DeepSeek V4.1 Flash interpreter, strict JSON validation | pass with stubbed OpenRouter HTTP; `AI` badge and 3 options verified |
| RULES fallback with no key / bad response | pass — demo shows `AI READING (0.60) RULES` (`02-ai-options.png`) |
| AI never invents numbers | pass — interpreter receives only computed `BacktestMetrics` |
| Select option → paper order → Telegram receipt | pass (`03-paper-order.png`) |
| Three-second paper undo → position restored → `PAPER CANCELLED` | pass (`04-paper-undone.png`) |
| Alert arming and Telegram notification | pass — demo outbox contains `Signal ALERT ARMED` |
| Long-press digest | pass (`05-alert-digest.png`) |
| Voice command → symbol → backtest → options | pass via backend transcript channel (`06-voice-command.png`) |
| Per-device scoping and SQLite persistence | pass — duplicate message IDs are scoped as `id:deviceToken`; state survives restart |
| Microphone path | on by default unless `VITE_ENABLE_MIC=false`; `app.json` declares `g2-microphone` |
| Webhook secret enforcement and real update parsing | pass with stubbed Bot API |
| Binance 24h quote + legacy message triage | pass — `why:` lines, price-in-reply, send/undo still covered |
| End-to-end demo script | PASS — `session -> backtest -> AI options -> Telegram -> paper order -> undo -> alert` |
| Recorded video | 70 s, 1280×720 H.264, captions aligned to screens after recut from the raw capture |

## Bugs found and fixed in this round

1. **Captions were one chapter behind the screens.** The first recorded cut paired the session screen with the "Exchange session" caption only after the screen had changed. Recut from `signal-demo-raw.mp4`, trimmed the 2-second stale startup frame, padded to 1280×720 and retimed all seven captions.
2. **`signal.ehpk` was older than the final G2 source edits.** Repacked after `screens.ts` and `main.ts` changed so the deliverable matches the tested build.
3. **Docs described the old 01-primary messaging storyboard.** README, submission copy, demo storyboard and this report now describe the implemented 03+04 loop.
4. **Per-device message ID collision from the earlier audit** remains fixed: inserts use `${message.id}:${token}` as the primary key.
5. **Mic gating from the earlier audit** remains fixed: `micEnabled` is true unless explicitly set to `'false'`.
6. Earlier retained fixes: Vitest `node:sqlite` loading, six-variant AI draft overflow, digest channel grouping, duplicate `why:` labels, device scoping across routes, two-factor pairing, large-price rounding and demo device fallback.

## What still cannot be verified here

- **Live OpenRouter key.** The AI path is tested with a stubbed HTTP response. The demo and screenshots show the honest `RULES` badge; no paid key was available for a live call.
- **Real Telegram bot and webhook delivery.** The real adapter, including `deleteMessage`, is unit-tested with a stubbed `fetch`, but no live token or public HTTPS webhook was used.
- **Real G2 hardware, ring input, and live mic STT.** The simulator has no voice-injection endpoint, so the demo uses a backend transcript channel.
- **Live market conditions.** Backtest and quote calls use the public Binance API with a stubbed fallback in tests; numbers in the video are whatever the public feed returned at recording time.
- **Long-running multi-user production use.** SQLite and device tokens make scoping safe, but there is no auth beyond the pairing suffix and no rate limiting.

## Current win-probability view

| Criterion | Weight | Assessment |
|---|---|---|
| Usefulness | 30 | Strong differentiator: reproducible backtest evidence plus plain-language reading and a reversible paper action, not just a price ticker. |
| Read and write | 25 | G2 displays computed metrics/options and writes a paper order back; Telegram delivers receipts and cancellations. No real exchange write. |
| Technical execution | 20 | Deterministic server-side math, validated LLM JSON with fallback, per-device SQLite, undoable paper ledger, tested webhook adapter. |
| Display and voice UX | 15 | Seven clean G2 screens and a voice command, but simulator-only footage; no hardware proof. |
| Business and safety | 10 | Paper-only by construction, explicit not-advice badge, read-only market data, Telegram audit trail. |

**Update 2026-11-29:** the live VPS, real Telegram webhook, authenticated MCP bridge, Paperclip service, Workspace configuration helper, project homepage and a new Full HD narrated demo are now in place. That materially raises the case for the Grand Prize — roughly **25–35% if the new video is made public and the production `.ehpk` is uploaded**. It is still not the favourite: the footage is simulator-only, the deployed interpreter uses the honest `RULES` fallback because no live OpenRouter key is set, and the Paperclip Workspace chat has not been independently verified. The most realistic targets remain a 03 track placement and Best Telegram integration, but the project is now a credible Grand Prize contender rather than a long shot.
