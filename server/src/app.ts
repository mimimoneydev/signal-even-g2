import express, { type Request, type Response } from 'express'
import { createServer, type Server } from 'node:http'
import { WebSocket, WebSocketServer } from 'ws'
import { parseVoice, type Variant } from './drafts.js'
import { fetchQuote } from './market.js'
import { fetchBacktest, type BacktestMetrics } from './backtest.js'
import { interpretBacktest, rulesInterpretation, type TradeOption } from './interpreter.js'
import type { Store } from './store.js'
import type { AppConfig, IncomingMessage } from './types.js'
import type { AdapterWithUpdates } from './telegram.js'
import { registerMcpRoute } from './mcp.js'

const COMPANION_PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Signal pairing</title><style>
body{font:16px/1.5 system-ui,sans-serif;max-width:34rem;margin:4rem auto;padding:0 1rem;color:#222}
input{padding:.6rem;font-size:1.2rem;width:8rem;letter-spacing:.15em}button{padding:.65rem 1rem;font-size:1rem}
#status{margin-top:1rem;color:#0a6b3d}code{background:#eee;padding:.1rem .4rem}label{display:block;margin:.8rem 0}
</style></head><body>
<h1>Pair Signal with your glasses</h1>
<p>Send <code>/pair</code> to your Signal Telegram bot. It replies with a six-digit code. Open Signal on G2 to see that code <em>and</em> your four-character device suffix.</p>
<form id="pair">
  <label>Bot code <input id="code" inputmode="numeric" maxlength="6" placeholder="000000" required></label>
  <label>Device suffix <input id="suffix" maxlength="4" placeholder="AB12" required></label>
  <button type="submit">Pair</button>
</form><div id="status"></div>
<script>
const params=new URLSearchParams(location.search);
if(params.get('suffix')) document.getElementById('suffix').value=params.get('suffix');
document.getElementById('pair').addEventListener('submit',async(e)=>{e.preventDefault();
const code=document.getElementById('code').value.trim();
const suffix=document.getElementById('suffix').value.trim().toUpperCase();
const r=await fetch('/api/pair/claim',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code,deviceToken:suffix})});
const b=await r.json();
document.getElementById('status').textContent=r.ok&&b.ok?'Paired. Signal will refresh on your glasses.':'That code or suffix did not work. Try again.';});
</script>
</body></html>`

function pcmToWav(pcm: Uint8Array): Uint8Array {
  const buffer = new ArrayBuffer(44 + pcm.byteLength)
  const view = new DataView(buffer)
  const write = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i))
  }
  write(0, 'RIFF')
  view.setUint32(4, 36 + pcm.byteLength, true)
  write(8, 'WAVE')
  write(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, 16000, true)
  view.setUint32(28, 32000, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  write(36, 'data')
  view.setUint32(40, pcm.byteLength, true)
  new Uint8Array(buffer).set(pcm, 44)
  return new Uint8Array(buffer)
}

function deviceOf(req: Request): string {
  const fromQuery = String(req.query.deviceId ?? '')
  const fromBody = String(req.body?.deviceId ?? '')
  return fromQuery || fromBody || 'unknown'
}

export interface SignalServer {
  app: express.Express
  server: Server
}

export function createSignalServer(config: AppConfig, store: Store, adapter: AdapterWithUpdates): SignalServer {
  const app = express()
  let broadcast: (payload: unknown) => void = () => undefined
  let broadcastTo: (token: string, payload: unknown) => void = () => undefined
  const socketDevices = new WeakMap<WebSocket, string>()

  app.use(express.json({ limit: '2mb' }))
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-telegram-bot-api-secret-token')
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
    if (req.method === 'OPTIONS') {
      res.status(204).end()
      return
    }
    next()
  })

  const notifyTelegram = async (token: string, text: string): Promise<number> => {
    const chats = store.getDeviceChatIds(token)
    for (const chat of chats) await adapter.sendMessage(chat, text)
    return chats.length
  }

  const quoteFor = (symbol: string) => fetchQuote(symbol, config.binanceBaseUrl, config.marketTtlMs)

  const buildInterpretation = async (
    token: string,
    symbol: string,
    prompt: string,
    metrics: BacktestMetrics,
  ) => {
    const input = { symbol, prompt, metrics }
    const result = config.openRouterKey
      ? await interpretBacktest(input, config.openRouterKey, config.openRouterModel)
      : rulesInterpretation(input)
    const saved = store.saveInterpretation(token, symbol, prompt, metrics, result)
    const optionsText = result.options.map((option) => `${option.id} ${option.label}`).join('\n')
    await notifyTelegram(
      token,
      `Signal AI · ${symbol}\n${result.headline}\n${result.interpretation}\n${optionsText}\n${result.safety}`,
    )
    return saved
  }

  const handleAiCommand = async (chatId: string, text: string): Promise<void> => {
    const tokens = store.getDevicesForChat(chatId)
    const token = tokens[0] ?? 'unknown'
    const symbol = text.match(/\b(BTC|ETH|SOL|BNB)\b/i)?.[1]?.toUpperCase() ?? 'BTC'
    const prompt = text.replace(/^\/(ai|bt)\s*/i, '').trim() || `Interpret ${symbol} backtest`
    try {
      const metrics = await fetchBacktest(symbol, '15m', 96, config.binanceBaseUrl)
      await buildInterpretation(token, symbol, prompt, metrics)
    } catch {
      await notifyTelegram(token, 'Signal AI could not reach market data. Try again shortly.')
    }
  }

  app.get('/health', (req: Request, res: Response) => {
    res.json({ ok: true, mode: config.mode, paired: store.isPaired(deviceOf(req)) })
  })

  app.get('/api/market/:symbol', async (req: Request, res: Response) => {
    const symbol = String(req.params.symbol ?? '').toUpperCase()
    if (!/^[A-Z]{3,5}$/.test(symbol)) {
      res.status(400).json({ error: 'Invalid symbol' })
      return
    }
    const quote = await fetchQuote(symbol, config.binanceBaseUrl, config.marketTtlMs)
    if (!quote) {
      res.status(502).json({ error: 'Market data unavailable' })
      return
    }
    res.json(quote)
  })

  app.get('/', (_req: Request, res: Response) => {
    res.type('html').send(COMPANION_PAGE)
  })

  app.post('/api/pair/request', (req: Request, res: Response) => {
    res.json(store.requestPair(String(req.body?.chatId ?? '*')))
  })

  app.get('/api/pair/current', (req: Request, res: Response) => {
    res.json(store.currentPair(deviceOf(req)))
  })

  app.post('/api/demo/reset', (_req: Request, res: Response) => {
    if (config.mode !== 'mock') {
      res.status(403).json({ error: 'Demo reset is only available in mock mode' })
      return
    }
    store.reset()
    broadcast({ type: 'reset-view' })
    res.json({ ok: true })
  })

  app.post('/api/demo/pair', (req: Request, res: Response) => {
    if (config.mode !== 'mock') {
      res.status(403).json({ error: 'Demo pairing is only available in mock mode' })
      return
    }
    const token = deviceOf(req)
    store.pairDevice(token)
    res.json({ paired: true, deviceId: token, deviceSuffix: store.getDeviceSuffix(token) })
  })

  app.get('/api/demo/devices', (_req: Request, res: Response) => {
    if (config.mode !== 'mock') {
      res.status(403).json({ error: 'Demo device list is only available in mock mode' })
      return
    }
    res.json({ devices: store.listDevices() })
  })

  app.post('/api/pair/claim', (req: Request, res: Response) => {
    const code = String(req.body?.code ?? '')
    const token = String(req.body?.deviceToken ?? req.body?.deviceId ?? '')
    const result = store.claimPair(code, token)
    res.json({ ok: result.ok, paired: result.ok, deviceId: result.deviceToken })
  })

  app.get('/api/session', async (req: Request, res: Response) => {
    const token = deviceOf(req)
    const positions = store.getPositions(token)
    const quotes = await Promise.all(positions.map((position) => quoteFor(position.symbol).catch(() => null)))
    const rows = positions.map((position, index) => {
      const quote = quotes[index]
      const price = quote?.price ?? position.avgPrice
      const changePct = quote?.changePct ?? 0
      return {
        ...position,
        price,
        changePct,
        value: Math.round(position.qty * price * 100) / 100,
        pnl: Math.round((price - position.avgPrice) * position.qty * 100) / 100,
      }
    })
    const equity = Math.round(rows.reduce((sum, row) => sum + row.value, 0) * 100) / 100
    const pnl = Math.round(rows.reduce((sum, row) => sum + row.pnl, 0) * 100) / 100
    const changePctBySymbol = Object.fromEntries(rows.map((row) => [row.symbol, row.changePct]))
    const triggered = store.evaluateAlerts(token, changePctBySymbol)
    for (const alert of triggered) {
      void notifyTelegram(
        token,
        `Signal ALERT · ${alert.symbol} moved ${alert.thresholdPct}% ${alert.direction} threshold. Check your G2.`,
      )
    }
    res.json({
      token,
      deviceSuffix: store.getDeviceSuffix(token),
      equity,
      pnl,
      positions: rows,
      alerts: store.getAlerts(token),
      triggeredAlerts: triggered.length,
    })
  })

  app.post('/api/backtest', async (req: Request, res: Response) => {
    const token = deviceOf(req)
    const symbol = String(req.body?.symbol ?? 'BTC').toUpperCase()
    const interval = String(req.body?.interval ?? '15m')
    const limit = Number(req.body?.limit ?? 96)
    try {
      const metrics = await fetchBacktest(symbol, interval, limit, config.binanceBaseUrl)
      res.json(metrics)
    } catch (error) {
      res.status(502).json({ error: error instanceof Error ? error.message : 'Backtest failed' })
    }
  })

  app.post('/api/interpret', async (req: Request, res: Response) => {
    const token = deviceOf(req)
    const symbol = String(req.body?.symbol ?? 'BTC').toUpperCase()
    const prompt = String(req.body?.prompt ?? `Interpret ${symbol}`).slice(0, 300)
    const metrics = (req.body?.metrics ?? null) as BacktestMetrics | null
    if (!metrics || !Number.isFinite(metrics.simulatedPct)) {
      res.status(400).json({ error: 'metrics are required' })
      return
    }
    try {
      const saved = await buildInterpretation(token, symbol, prompt, metrics)
      res.json(saved)
    } catch (error) {
      res.status(502).json({ error: error instanceof Error ? error.message : 'Interpretation failed' })
    }
  })

  app.post('/api/options/:id/choose', async (req: Request, res: Response) => {
    const token = deviceOf(req)
    const saved = store.getInterpretation(req.params.id, token)
    if (!saved) {
      res.status(404).json({ error: 'Unknown interpretation' })
      return
    }
    const optionId = String(req.body?.option ?? 'B').toUpperCase()
    const option = saved.result.options.find((item) => item.id === optionId)
    if (!option) {
      res.status(400).json({ error: 'Unknown option' })
      return
    }
    const quote = await quoteFor(saved.symbol)
    const price = quote?.price ?? saved.metrics.lastPrice
    const chosen = store.chooseOption(req.params.id, token, option as TradeOption, price)
    if (!chosen) {
      res.status(409).json({ error: 'Option already chosen' })
      return
    }
    await notifyTelegram(token, chosen.text)
    res.json({ ok: true, ...chosen })
  })

  app.post('/api/paper/undo', async (req: Request, res: Response) => {
    const token = deviceOf(req)
    const order = store.undoPaperOrder(String(req.body?.orderId ?? ''), token)
    if (!order) {
      res.status(404).json({ error: 'Paper order not found or already undone' })
      return
    }
    await notifyTelegram(token, `PAPER CANCELLED · ${order.side} ${order.qty} ${order.symbol} · position restored`)
    res.json({ ok: true, order })
  })

  app.get('/api/alerts', (req: Request, res: Response) => {
    res.json({ alerts: store.getAlerts(deviceOf(req)) })
  })

  app.post('/api/alerts', async (req: Request, res: Response) => {
    const token = deviceOf(req)
    const symbol = String(req.body?.symbol ?? 'BTC').toUpperCase()
    const direction = String(req.body?.direction ?? 'below') === 'above' ? 'above' : 'below'
    const thresholdPct = Math.abs(Number(req.body?.thresholdPct ?? 3))
    if (!Number.isFinite(thresholdPct) || thresholdPct <= 0) {
      res.status(400).json({ error: 'thresholdPct is required' })
      return
    }
    const alert = store.setAlert(token, symbol, direction, thresholdPct)
    await notifyTelegram(token, `Signal ALERT ARMED · ${symbol} ${direction} ${thresholdPct}%`)
    res.json({ ok: true, alert })
  })

  app.get('/api/queue', (req: Request, res: Response) => {
    res.json(store.getQueue(deviceOf(req)))
  })

  app.post('/api/items/:id/draft', (req: Request, res: Response) => {
    const variant = String(req.body?.variant ?? 'default') as Variant
    const token = deviceOf(req)
    const draft = store.draftFor(req.params.id, variant, token)
    if (!draft) {
      res.status(404).json({ error: 'Unknown or handled message' })
      return
    }
    const candidate = store.getCandidate(req.params.id, token)
    res.json({
      id: req.params.id,
      text: draft,
      variants: candidate?.variants ?? [],
      variant,
      draftSource: candidate?.draftSource ?? 'template',
      threadCount: candidate?.threadCount ?? 1,
    })
  })

  app.post('/api/items/:id/redraft', async (req: Request, res: Response) => {
    const token = deviceOf(req)
    const draft = await store.redraft(req.params.id, token)
    if (!draft) {
      res.status(404).json({ error: 'Unknown or handled message' })
      return
    }
    const candidate = store.getCandidate(req.params.id, token)
    res.json({ id: req.params.id, text: draft, draftSource: candidate?.draftSource ?? 'template' })
  })

  app.post('/api/items/:id/send', async (req: Request, res: Response) => {
    const token = deviceOf(req)
    const candidate = store.getCandidate(req.params.id, token)
    if (!candidate) {
      res.status(404).json({ error: 'Unknown or handled message' })
      return
    }
    const text = String(req.body?.text ?? '').trim()
    if (!text) {
      res.status(400).json({ error: 'Empty reply' })
      return
    }
    const via = String(req.body?.via ?? 'tap')
    const result = await adapter.sendMessage(candidate.message.chatId, text)
    if (!result.ok) {
      res.status(502).json({ error: 'Messaging provider rejected the reply' })
      return
    }
    const entry = store.markSent(req.params.id, text, via, result.messageId ?? '', token)
    res.json({ ok: true, entry })
  })

  app.post('/api/undo', async (req: Request, res: Response) => {
    const token = deviceOf(req)
    const entryId = String(req.body?.entryId ?? '')
    const entry = store.getOutboxEntry(entryId, token)
    if (!entry || entry.undone) {
      res.status(404).json({ error: 'Reply not found or already undone' })
      return
    }
    const deleted = adapter.deleteMessage
      ? await adapter.deleteMessage(entry.chatId, entry.providerMessageId)
      : true
    if (!deleted) {
      res.status(502).json({ error: 'Messaging provider could not delete the reply' })
      return
    }
    store.confirmUndo(entryId, token)
    res.json({ ok: true, entryId })
  })

  app.post('/api/items/:id/dismiss', (req: Request, res: Response) => {
    const ok = store.markDismissed(req.params.id, deviceOf(req))
    res.status(ok ? 200 : 404).json({ ok })
  })

  app.post('/api/demo/inject', (req: Request, res: Response) => {
    if (config.mode !== 'mock') {
      res.status(403).json({ error: 'Demo injection is only available in mock mode' })
      return
    }
    const now = Date.now()
    const message: IncomingMessage = {
      id: `mock-${now}-${Math.random().toString(36).slice(2, 7)}`,
      chatId: String(req.body?.chatId ?? 'demo-group'),
      chatTitle: String(req.body?.chatTitle ?? '#launch'),
      sender: String(req.body?.sender ?? 'ana'),
      text: String(req.body?.text ?? ''),
      ts: now,
      replyToSender: req.body?.replyToSender ? String(req.body.replyToSender) : undefined,
    }
    if (!message.text) {
      res.status(400).json({ error: 'text is required' })
      return
    }
    adapter.inject?.(message, deviceOf(req))
    res.json({ ok: true, message })
  })

  app.get('/api/demo/outbox', (req: Request, res: Response) => {
    if (config.mode !== 'mock') {
      res.status(403).json({ error: 'Demo outbox is only available in mock mode' })
      return
    }
    res.json({ entries: store.outbox(deviceOf(req)) })
  })

  app.get('/api/demo/telegram', (req: Request, res: Response) => {
    if (config.mode !== 'mock') {
      res.status(403).json({ error: 'Telegram inbox is only available in mock mode' })
      return
    }
    const chats = new Set(store.getDeviceChatIds(deviceOf(req)))
    res.json({ sent: (adapter.sent ?? []).filter((item) => chats.size === 0 || chats.has(item.chatId)) })
  })

  app.post('/api/demo/say', (req: Request, res: Response) => {
    const text = String(req.body?.text ?? '').trim()
    if (!text) {
      res.status(400).json({ error: 'text is required' })
      return
    }
    const token = deviceOf(req)
    const entry = store.pushVoice(text, token)
    broadcastTo(token, { type: 'voice', entries: [entry] })
    res.json({ entry, variant: parseVoice(text) })
  })

  app.get('/api/demo/voice', (req: Request, res: Response) => {
    res.json({ entries: store.voiceSince(Number(req.query.since ?? 0), deviceOf(req)) })
  })

  app.post('/api/stt', async (req: Request, res: Response) => {
    if (!config.sttKey) {
      res.status(501).json({ error: 'STT is not configured; use demo transcript mode' })
      return
    }
    const pcmBase64 = String(req.body?.pcm ?? '')
    if (!pcmBase64) {
      res.status(400).json({ error: 'pcm is required' })
      return
    }
    try {
      const wav = pcmToWav(Buffer.from(pcmBase64, 'base64'))
      const form = new FormData()
      form.append('file', new Blob([wav.buffer.slice(0) as ArrayBuffer], { type: 'audio/wav' }), 'speech.wav')
      form.append('model', 'whisper-1')
      const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${config.sttKey}` },
        body: form,
        signal: AbortSignal.timeout(15000),
      })
      if (!response.ok) {
        res.status(502).json({ error: 'Transcription provider failed' })
        return
      }
      const body = (await response.json()) as { text?: string }
      res.json({ text: body.text ?? '', variant: parseVoice(body.text ?? '') })
    } catch {
      res.status(502).json({ error: 'Transcription failed' })
    }
  })

  app.post('/api/telegram/webhook', (req: Request, res: Response) => {
    if (config.webhookSecret && req.header('x-telegram-bot-api-secret-token') !== config.webhookSecret) {
      res.status(401).json({ error: 'Invalid webhook secret' })
      return
    }
    adapter.handleUpdate(req.body)
    const update = req.body as {
      message?: { chat?: { id?: number | string }; text?: string }
      channel_post?: { chat?: { id?: number | string }; text?: string }
    }
    const raw = update.message ?? update.channel_post
    const chatId = String(raw?.chat?.id ?? '')
    const text = String(raw?.text ?? '')
    if (chatId && /^\/(ai|bt)\b/i.test(text)) void handleAiCommand(chatId, text)
    res.json({ ok: true })
  })

  registerMcpRoute(app, config, store, {
    backtest: (symbol, interval, limit) => fetchBacktest(symbol, interval, limit, config.binanceBaseUrl),
    interpret: (token, symbol, prompt, metrics) => buildInterpretation(token, symbol, prompt, metrics),
    quote: quoteFor,
    notify: notifyTelegram,
  })

  const server = createServer(app)
  const wss = new WebSocketServer({ noServer: true })

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url ?? '/', 'http://localhost')
    if (url.pathname !== '/ws') {
      socket.destroy()
      return
    }
    const token = url.searchParams.get('deviceId') ?? 'unknown'
    wss.handleUpgrade(request, socket, head, (ws) => {
      socketDevices.set(ws, token)
      wss.emit('connection', ws, token)
    })
  })

  const sendQueue = (ws: WebSocket) => {
    if (ws.readyState !== WebSocket.OPEN) return
    const token = socketDevices.get(ws) ?? 'unknown'
    ws.send(JSON.stringify({ type: 'queue', data: store.getQueue(token) }))
  }

  wss.on('connection', (ws: WebSocket) => {
    sendQueue(ws)
    const unsubscribe = store.subscribe(() => sendQueue(ws))
    ws.on('close', unsubscribe)
    ws.on('error', unsubscribe)
  })

  broadcast = (payload: unknown) => {
    const data = JSON.stringify(payload)
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) client.send(data)
    }
  }

  broadcastTo = (token: string, payload: unknown) => {
    const data = JSON.stringify(payload)
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN && socketDevices.get(client) === token) client.send(data)
    }
  }

  return { app, server }
}
