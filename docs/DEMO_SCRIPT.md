# Demo video storyboard (≤3 minutes)

## Recorded video

`docs/demo-video/signal-demo.mp4` is a **70-second screen recording of the real Even Hub simulator window**, not a slideshow of still frames. It is 1280×720 H.264 with burned-in captions aligned to the screens. `signal-demo-raw.mp4` is the unedited 72-second capture used as the source.

The recording was driven end to end against the mock backend. No OpenRouter key was set, so the interpreter badge honestly reads `RULES`; the AI path is covered by a stubbed HTTP test. The voice command is injected through the backend transcript channel because the simulator exposes no microphone-injection endpoint.

| Time | On glasses | Caption / point |
|---|---|---|
| 0:00–0:06 | `SESSION 1/3` with live BTC price, qty, value and PnL | "Exchange session - live Binance prices and paper PnL" (`00-session.png`) |
| 0:06–0:16 | `BT 15m BTC 96c`, `SMA7x25`, `WIN`, `SIM`, `DD`, `last SELL` | "Deterministic 15m backtest - trades, win rate, drawdown" (`01-backtest.png`) |
| 0:16–0:26 | `AI READING (0.60) RULES` with A/B/C options and `PAPER ONLY · NOT ADVICE` | "AI reading - DeepSeek via OpenRouter or explicit RULES fallback" (`02-ai-options.png`) |
| 0:26–0:32 | `> PAPER ORDER SENT` then `> PAPER CANCELLED`, `tap=UNDO (3s)` | "Select a paper option - one-tap send, 3-second undo" (`03-paper-order.png`, `04-paper-undone.png`) |
| 0:32–0:42 | Back to `SESSION` with the ledger updated | "Paper ledger updates after send and undo" |
| 0:42–0:50 | `LATEST CHANNELS` digest | "Options, alerts, orders and cancellations go to Telegram" (`05-alert-digest.png`) |
| 0:50–1:10 | `AI READING` for ETH after a spoken command | "Hold and speak - voice command becomes AI options" (`06-voice-command.png`) |

## What the demo verifies

- `npm run demo` completes and prints `PASS: session -> backtest -> AI options -> Telegram -> paper order -> undo -> alert`.
- Telegram mock outbox contains `Signal AI · BTC`, `PAPER ORDER`, `PAPER CANCELLED` and `Signal ALERT ARMED`.
- The paper session has positions; after undo, the previous quantity is restored.
- All captured frames stay within 42 columns, 10 lines and the 576×288 monochrome display.

## Producing the video again

1. `npm run dev` and `npm run simulate`, then `npm run demo` to refresh `docs/demo-frames/*.png`.
2. Capture the simulator window with `screencapture -v -V 80 -R <window-rect> docs/demo-video/signal-demo-raw.mp4`.
3. Burn in captions with ffmpeg, trimming the first two seconds and padding to 1280×720. Captions must match the screen they describe; the previous cut had captions offset by one chapter and was replaced.
4. Keep the final file under three minutes and verify duration/codec before uploading.

## Second captioned video

`docs/futures-video/signal-futures-g2-demo.mp4` is a 96-second, differently labeled cut: **Signal Futures — G2 in operation**. It uses `npm run demo:futures` with longer holds, a new seven-frame set in `docs/futures-frames/`, and on-video captions that transcribe what is happening on each screen. The exact caption text, with timestamps, is in `docs/futures-video/signal-futures-transcript.txt`. The first 70-second cut remains available as `docs/demo-video/signal-demo.mp4`.

## Highest-value future upgrade

If G2 hardware is available, replace the simulator window with a real-device shot of the session → options → undo loop. That is still the strongest evidence for display/voice UX scoring.
