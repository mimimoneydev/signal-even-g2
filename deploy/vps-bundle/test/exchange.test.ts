import { afterEach, describe, expect, it, vi } from 'vitest'
import { computeBacktest, type BacktestMetrics } from '../src/backtest.js'
import { interpretBacktest, rulesInterpretation } from '../src/interpreter.js'
import { Store } from '../src/store.js'
import type { AppConfig } from '../src/types.js'

const config: AppConfig = {
  port: 0,
  mode: 'mock',
  botToken: '',
  webhookSecret: '',
  meHandle: 'mike',
  chatIds: [],
  openRouterKey: '',
  openRouterModel: 'deepseek/deepseek-v4.1-flash-1017',
  sttKey: '',
  pairingTtlMs: 600000,
  dbFile: ':memory:',
  binanceBaseUrl: 'https://api.binance.com',
  marketTtlMs: 30000,
  paperclipSecret: 'test-paperclip-secret',
}

afterEach(() => vi.unstubAllGlobals())

function metrics(overrides: Partial<BacktestMetrics> = {}): BacktestMetrics {
  return {
    symbol: 'BTC', interval: '15m', candles: 96, trades: 12, wins: 7, winRate: 58.3,
    simulatedPct: 3.4, maxDrawdownPct: 2.1, lastSignal: 'BUY', lastPrice: 59166,
    ...overrides,
  }
}

describe('backtest engine', () => {
  it('produces deterministic metrics from close prices', () => {
    const closes = Array.from({ length: 96 }, (_, index) => 100 + Math.sin(index / 6) * 8 + index * 0.3)
    const first = computeBacktest(closes, 'BTC')
    const second = computeBacktest(closes, 'BTC')
    expect(first).toEqual(second)
    expect(first.candles).toBe(96)
    expect(first.trades).toBeGreaterThan(0)
    expect(Number.isFinite(first.simulatedPct)).toBe(true)
    expect(['BUY', 'SELL', 'HOLD']).toContain(first.lastSignal)
  })
})

describe('DeepSeek interpreter', () => {
  it('falls back to deterministic rules without a key', async () => {
    const result = await interpretBacktest(
      { symbol: 'BTC', prompt: 'interpret', metrics: metrics() },
      '',
      config.openRouterModel,
    )
    expect(result.source).toBe('rules')
    expect(result.options).toHaveLength(3)
    expect(result.safety).toContain('NOT ADVICE')
  })

  it('parses strict JSON from OpenRouter', async () => {
    const body = {
      headline: 'Trend positive',
      interpretation: 'Backtest shows steady gains with contained drawdown.',
      confidence: 0.92,
      options: [
        { id: 'A', label: 'Paper buy 0.05 BTC', action: 'buy', qty: 0.05 },
        { id: 'B', label: 'Wait', action: 'wait', qty: 0 },
        { id: 'C', label: 'Reduce 0.02 BTC', action: 'reduce', qty: 0.02 },
      ],
    }
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ choices: [{ message: { content: JSON.stringify(body) } }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    ))
    vi.stubGlobal('fetch', fetchMock)
    const result = await interpretBacktest(
      { symbol: 'BTC', prompt: 'interpret', metrics: metrics() },
      'test-key',
      'deepseek/deepseek-v4.1-flash-1017',
      fetchMock as unknown as typeof fetch,
    )
    expect(result.source).toBe('ai')
    expect(result.confidence).toBe(0.92)
    expect(result.options.map((option) => option.id)).toEqual(['A', 'B', 'C'])
  })

  it('rules interpretation stays cautious for weak backtests', () => {
    const result = rulesInterpretation({ symbol: 'SOL', prompt: 'x', metrics: metrics({ simulatedPct: -4.2, maxDrawdownPct: 8 }) })
    expect(result.headline).toContain('weak')
    expect(result.interpretation).toContain('Caution')
  })
})

describe('paper session store', () => {
  it('seeds positions, applies paper orders and restores on undo', () => {
    const store = new Store(config)
    store.pairDevice('device', 'chat-1')
    expect(store.getPositions('device').length).toBe(3)
    const saved = store.saveInterpretation('device', 'BTC', 'backtest BTC', metrics(), rulesInterpretation({ symbol: 'BTC', prompt: 'backtest BTC', metrics: metrics() }))
    const option = saved.result.options[0]
    const before = store.getPositions('device').find((position) => position.symbol === 'BTC')?.qty ?? 0
    const chosen = store.chooseOption(saved.id, 'device', option, 59000)
    expect(chosen?.order?.side).toBe('BUY')
    const after = store.getPositions('device').find((position) => position.symbol === 'BTC')?.qty ?? 0
    expect(after).toBeGreaterThan(before)
    const undone = store.undoPaperOrder(chosen?.order?.id ?? '', 'device')
    expect(undone?.undone).toBe(true)
    const restored = store.getPositions('device').find((position) => position.symbol === 'BTC')?.qty ?? 0
    expect(restored).toBeCloseTo(before)
  })

  it('arms and triggers a price alert once', () => {
    const store = new Store(config)
    const alert = store.setAlert('device', 'BTC', 'below', 3)
    expect(store.getAlerts('device').some((item) => item.id === alert.id)).toBe(true)
    expect(store.evaluateAlerts('device', { BTC: -3.5 })).toHaveLength(1)
    expect(store.evaluateAlerts('device', { BTC: -3.5 })).toHaveLength(0)
  })
})
