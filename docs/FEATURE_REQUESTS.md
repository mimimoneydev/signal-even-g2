# Feature requests for the APIs used

Submitted as the required "up to 5 things the APIs lacked" section.

1. **Telegram Bot API — expose a "needs response" signal.** Bots must infer whether a message is directed at a user. A `requires_response` flag or first-class mention/reply scope on webhook updates would remove heuristic filtering and improve accuracy.

2. **Telegram Bot API — richer channel context for bots.** Reading a channel's recent thread or the message a reply references requires extra calls and bot admin rights. A single `context` object on updates would make glanceable digests reliable.

3. **Telegram Mini Apps — a bridge from Mini App to Even Hub plugin.** Pairing currently requires a separate companion page. A documented deep-link/token handoff from a Mini App into a plugin WebView would remove a step for every user.

4. **Even Hub SDK — voice injection in the simulator.** The simulator can select a microphone input device but cannot inject a PCM/transcript event through the automation API. A `/api/voice` endpoint would let developers record deterministic voice demos without hardware.

5. **Even Hub SDK — foreground-safe alert events.** Plugins cannot notify when switched away. A narrow, user-approved "one card" alert channel for high-priority messages would let glanceable apps surface truly urgent items without becoming noisy.
