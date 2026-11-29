import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearMarketCache, detectMarketSignal, fetchQuote, formatMarketLine } from '../src/market.js'
import { withMarket } from '../src/drafts.js'
import type { MarketQuote } from '../src/types.js'

afterEach(() => {
  clearMarketCache()
  vi.unstubAllGlobals()
})

describe('Binance market integration', () => {
  it('detects tickers and amounts in chat messages', () => {
    expect(detectMarketSignal('@mike BTC broke 67k - approve?')).toMatchObject({ symbol: 'BTC' })
    expect(detectMarketSignal('move $500 into ETH today')).toMatchObject({ symbol: 'ETH' })
    expect(detectMarketSignal('ship Friday please')).toBeNull()
  })

  it('fetches and caches a live 24h quote', async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response(
      JSON.stringify({ lastPrice: '67412.50', priceChangePercent: '1.8' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    ))
    vi.stubGlobal('fetch', fetchMock)
    const first = await fetchQuote('BTC', 'https://example.test', 30000, fetchMock as unknown as typeof fetch)
    const second = await fetchQuote('BTC', 'https://example.test', 30000, fetchMock as unknown as typeof fetch)
    expect(first).toMatchObject({ symbol: 'BTC', price: 67412.5, changePct: 1.8, source: 'Binance' })
    expect(second).toEqual(first)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toContain('/api/v3/ticker/24hr?symbol=BTCUSDT')
  })

  it('formats a glanceable line and embeds it in the reply', () => {
    const quote: MarketQuote = {
      symbol: 'BTC', price: 67412.5, changePct: 1.8, source: 'Binance', fetchedAt: 1,
    }
    expect(formatMarketLine(quote)).toBe('BTC 67,412 +1.8% Binance')
    expect(withMarket('Tomorrow works.', quote)).toBe('Tomorrow works. (BTC 67,412 +1.8% 24h)')
  })
})
