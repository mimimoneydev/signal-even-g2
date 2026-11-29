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
  webhookSecret: '',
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
  res.end(JSON.stringify({ lastPrice: '67412.50', priceChangePercent: '1.8' }))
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

function rpc(method: string, params: Record<string, unknown> = {}, secret = 'test-paperclip-secret') {
  return fetch(`${base}/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-paperclip-secret': secret },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
}

describe('Paperclip MCP bridge', () => {
  it('rejects a missing or wrong secret', async () => {
    const missing = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' }),
    })
    expect(missing.status).toBe(401)
    const wrong = await rpc('initialize', {}, 'wrong')
    expect(wrong.status).toBe(401)
  })

  it('initializes and lists the paper-only tools', async () => {
    const init = await (await rpc('initialize')).json()
    expect(init.result.structuredContent.serverInfo.name).toBe('signal-mcp')
    expect(init.result.structuredContent.instructions).toContain('Paper-only')

    const listed = await (await rpc('tools/list')).json()
    const names = listed.result.structuredContent.tools.map((tool: { name: string }) => tool.name)
    expect(names).toContain('signal.backtest')
    expect(names).toContain('signal.interpret')
    expect(names).toContain('signal.paper.undo')
    expect(names).toContain('signal.notify')
  })

  it('runs backtest, interpret, paper order and undo through MCP', async () => {
    const device = 'mcp-device'
    const backtest = await (await rpc('tools/call', {
      name: 'signal.backtest',
      arguments: { symbol: 'BTC', interval: '15m', limit: 96 },
    })).json()
    const metrics = backtest.result.structuredContent
    expect(metrics.symbol).toBe('BTC')
    expect(Number.isFinite(metrics.simulatedPct)).toBe(true)

    const interpretation = await (await rpc('tools/call', {
      name: 'signal.interpret',
      arguments: { deviceId: device, symbol: 'BTC', prompt: 'MCP brief', metrics },
    })).json()
    const saved = interpretation.result.structuredContent
    expect(saved.id).toBeTruthy()
    expect(saved.result.options).toHaveLength(3)

    const chosen = await (await rpc('tools/call', {
      name: 'signal.options.choose',
      arguments: { deviceId: device, id: saved.id, option: 'A' },
    })).json()
    expect(chosen.result.structuredContent.order.id).toBeTruthy()

    const undone = await (await rpc('tools/call', {
      name: 'signal.paper.undo',
      arguments: { deviceId: device, orderId: chosen.result.structuredContent.order.id },
    })).json()
    expect(undone.result.structuredContent.ok).toBe(true)

    const notified = await (await rpc('tools/call', {
      name: 'signal.notify',
      arguments: { deviceId: device, text: 'Workspace brief: meeting in 15 minutes, BTC options ready.' },
    })).json()
    expect(notified.result.structuredContent.ok).toBe(true)

    const session = await (await rpc('tools/call', {
      name: 'signal.session',
      arguments: { deviceId: device },
    })).json()
    expect(session.result.structuredContent.positions.length).toBeGreaterThan(0)
  })
})
