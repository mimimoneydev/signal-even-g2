import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createSignalServer } from '../src/app.js'
import { Store } from '../src/store.js'
import { createAdapter } from '../src/telegram.js'
import type { AppConfig } from '../src/types.js'

const config: AppConfig = {
  port: 0,
  mode: 'mock',
  botToken: '',
  webhookSecret: 'test-secret',
  meHandle: 'mike',
  chatIds: [],
  openRouterKey: '',
  openRouterModel: 'test',
  sttKey: '',
  pairingTtlMs: 600000,
  binanceBaseUrl: 'https://api.binance.com',
  marketTtlMs: 30000,
  paperclipSecret: 'test-paperclip-secret',
  dbFile: ':memory:',
}

const store = new Store(config)
const adapter = createAdapter(config, store)
const { server } = createSignalServer(config, store, adapter)
let base = ''
const device = 'test-device'
let marketServer: Server

const marketStub = createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json' })
  if ((req.url ?? '').includes('/api/v3/klines')) {
    const rows = Array.from({ length: 96 }, (_, index) => {
      const close = 100 + Math.sin(index / 6) * 8 + index * 0.3
      return [index, String(close), String(close + 1), String(close - 1), String(close), '1000']
    })
    res.end(JSON.stringify(rows))
    return
  }
  res.end(JSON.stringify({ lastPrice: '67412.50', priceChangePercent: '1.8', url: req.url }))
})

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, resolve))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  await new Promise<void>((resolve) => marketStub.listen(0, resolve))
  config.binanceBaseUrl = `http://127.0.0.1:${(marketStub.address() as AddressInfo).port}`
})

afterAll(async () => {
  await new Promise<void>((resolve) => marketStub.close(() => resolve()))
  await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())))
})

async function post(path: string, body: unknown = {}, headers: Record<string, string> = {}) {
  return fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
}

describe('Signal backend end to end', () => {
  it('serves health and companion page', async () => {
    const health = await (await fetch(`${base}/health?deviceId=${device}`)).json()
    expect(health).toMatchObject({ ok: true, mode: 'mock' })
    const page = await (await fetch(`${base}/`)).text()
    expect(page).toContain('Device suffix')
  })

  it('pairs only with a valid code and device suffix', async () => {
    await fetch(`${base}/api/queue?deviceId=${device}`)
    const pairing = (await (await post('/api/pair/request', { deviceId: device })).json()) as { code: string }
    expect(pairing.code).toMatch(/^\d{6}$/)
    const suffix = store.getDeviceSuffix(device)
    const bad = await post('/api/pair/claim', { code: '000000', deviceToken: suffix })
    expect((await bad.json()).paired).toBe(false)
    const good = await post('/api/pair/claim', { code: pairing.code, deviceToken: suffix })
    expect((await good.json()).paired).toBe(true)
    expect(store.isPaired(device)).toBe(true)
  })

  it('filters, drafts, sends, undoes and dismisses', async () => {
    await post('/api/demo/inject', { deviceId: device, chatId: 'c1', chatTitle: '#launch', sender: 'ana', text: '@mike can we ship Friday?' })
    await post('/api/demo/inject', { deviceId: device, chatId: 'c1', chatTitle: '#launch', sender: 'bob', text: 'lol' })
    await post('/api/demo/inject', { deviceId: device, chatId: 'c2', chatTitle: '#ops', sender: 'liu', text: 'decision needed on the price', replyToSender: 'mike' })

    const queue = (await (await fetch(`${base}/api/queue?deviceId=${device}`)).json()) as {
      paired: boolean
      deviceSuffix: string
      candidates: { id: string; reasons: string[]; draftSource: string }[]
      stats: { pending: number }
    }
    expect(queue.paired).toBe(true)
    expect(queue.deviceSuffix).toHaveLength(4)
    expect(queue.candidates).toHaveLength(2)
    expect(queue.candidates[0].reasons.length).toBeGreaterThan(0)
    expect(queue.candidates[0].draftSource).toBe('template')

    const id = queue.candidates[0].id
    const draft = (await (await post(`/api/items/${id}/draft`, { deviceId: device, variant: 'yes' })).json()) as { text: string; variants: string[] }
    expect(draft.text).toContain('Yes')
    expect(draft.variants).toHaveLength(5)

    const sent = (await (await post(`/api/items/${id}/send`, { deviceId: device, text: draft.text, via: 'ring' })).json()) as { entry: { id: string } }
    expect(sent.entry.id).toBeTruthy()
    expect(store.outbox(device).at(-1)).toMatchObject({ text: draft.text, via: 'ring', undone: false })

    const afterSend = (await (await fetch(`${base}/api/queue?deviceId=${device}`)).json()) as { candidates: unknown[] }
    expect(afterSend.candidates).toHaveLength(1)

    const undo = await post('/api/undo', { deviceId: device, entryId: sent.entry.id })
    expect(undo.status).toBe(200)
    expect(store.outbox(device).at(-1)?.undone).toBe(true)
    const afterUndo = (await (await fetch(`${base}/api/queue?deviceId=${device}`)).json()) as { candidates: unknown[] }
    expect(afterUndo.candidates).toHaveLength(2)

    const remaining = afterUndo.candidates as { id: string }[]
    for (const item of remaining) {
      expect((await post(`/api/items/${item.id}/dismiss`, { deviceId: device })).status).toBe(200)
    }
    const empty = (await (await fetch(`${base}/api/queue?deviceId=${device}`)).json()) as { candidates: unknown[] }
    expect(empty.candidates).toHaveLength(0)
  })

  it('scopes data by device token', async () => {
    const other = await (await fetch(`${base}/api/queue?deviceId=other-device`)).json()
    expect(other).toMatchObject({ paired: false, deviceId: 'other-device' })
    expect(other.candidates).toHaveLength(0)
    expect(other.deviceSuffix).toHaveLength(4)
  })

  it('records injected voice transcripts for the simulator demo', async () => {
    const said = (await (await post('/api/demo/say', { deviceId: device, text: 'tomorrow' })).json()) as { variant: string }
    expect(said.variant).toBe('tomorrow')
    const heard = (await (await fetch(`${base}/api/demo/voice?since=0&deviceId=${device}`)).json()) as { entries: { text: string }[] }
    expect(heard.entries.at(-1)?.text).toBe('tomorrow')
  })

  it('rejects webhooks without the secret', async () => {
    const bad = await post('/api/telegram/webhook', { message: {} })
    expect(bad.status).toBe(401)
    const good = await post('/api/telegram/webhook', { message: {} }, { 'x-telegram-bot-api-secret-token': 'test-secret' })
    expect(good.status).toBe(200)
  })

  it('runs the exchange/AI flow and delivers options, orders and alerts to Telegram', async () => {
    const exchangeDevice = 'exchange-device'
    await fetch(`${base}/api/session?deviceId=${exchangeDevice}`)
    const pairing = (await (await post('/api/pair/request', { deviceId: exchangeDevice, chatId: 'chat-exchange' })).json()) as { code: string }
    await post('/api/pair/claim', { code: pairing.code, deviceToken: exchangeDevice })

    const sessionResponse = await fetch(`${base}/api/session?deviceId=${exchangeDevice}`)
    const session = (await sessionResponse.json()) as {
      equity: number
      positions: { symbol: string }[]
      error?: string
    }
    expect(session.positions.length).toBe(3)
    expect(session.equity).toBeGreaterThan(0)

    const backtest = (await (await post('/api/backtest', { deviceId: exchangeDevice, symbol: 'BTC' })).json()) as {
      symbol: string
      trades: number
    }
    expect(backtest.symbol).toBe('BTC')
    expect(backtest.trades).toBeGreaterThan(0)

    const interpretation = (await (await post('/api/interpret', {
      deviceId: exchangeDevice, symbol: 'BTC', prompt: 'backtest BTC', metrics: backtest,
    })).json()) as { id: string; result: { options: { id: string; action: string }[] } }
    expect(interpretation.result.options).toHaveLength(3)

    const chosen = (await (await post(`/api/options/${interpretation.id}/choose`, {
      deviceId: exchangeDevice, option: 'A',
    })).json()) as { ok: boolean; order?: { id: string } }
    expect(chosen.ok).toBe(true)
    expect(chosen.order?.id).toBeTruthy()

    const undone = await post('/api/paper/undo', { deviceId: exchangeDevice, orderId: chosen.order?.id })
    expect(undone.status).toBe(200)

    await post('/api/alerts', { deviceId: exchangeDevice, symbol: 'BTC', direction: 'below', thresholdPct: 3 })
    await post('/api/telegram/webhook', {
      message: { chat: { id: 'chat-exchange' }, text: '/ai BTC backtest' },
    })
    await new Promise((resolve) => setTimeout(resolve, 200))

    const telegram = (await (await fetch(`${base}/api/demo/telegram?deviceId=${exchangeDevice}`)).json()) as {
      sent: { chatId: string; text: string }[]
    }
    const texts = telegram.sent.map((item) => item.text).join('\n')
    expect(telegram.sent.every((item) => item.chatId === 'chat-exchange')).toBe(true)
    expect(texts).toContain('Signal AI · BTC')
    expect(texts).toContain('PAPER ORDER')
    expect(texts).toContain('PAPER CANCELLED')
    expect(texts).toContain('Signal ALERT ARMED')
  })

  it('attaches a live Binance quote and embeds it in the reply', async () => {
    await post('/api/demo/inject', {
      deviceId: device,
      chatId: 'c3',
      chatTitle: '#market',
      sender: 'ana',
      text: '@mike BTC above 67k - approve the alert?',
    })
    await new Promise((resolve) => setTimeout(resolve, 250))
    const queue = (await (await fetch(`${base}/api/queue?deviceId=${device}`)).json()) as {
      candidates: { id: string; reasons: string[]; market?: { symbol: string; price: number }; draft: string }[]
    }
    const candidate = queue.candidates.find((item) => item.market?.symbol === 'BTC')
    expect(candidate).toBeTruthy()
    expect(candidate?.reasons).toContain('market: BTC')
    expect(candidate?.market?.price).toBe(67412.5)
    expect(candidate?.draft).toContain('BTC 67,412 +1.8% 24h')
    const draft = (await (await post(`/api/items/${candidate?.id}/draft`, { deviceId: device, variant: 'yes' })).json()) as { text: string }
    expect(draft.text).toContain('BTC 67,412')
  })
})
