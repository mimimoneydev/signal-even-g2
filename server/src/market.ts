import type { MarketQuote } from './types.js'

const TICKERS = ['BTC', 'ETH', 'SOL', 'BNB'] as const
const TICKER_PATTERN = /\b(BTC|ETH|SOL|BNB)(?:\/USDT)?\b/i
const AMOUNT_PATTERN = /(?:\$\s?\d[\d,]*(?:\.\d+)?|\d[\d,]*(?:\.\d+)?\s?(?:USDT|USD))\b/i

export interface MarketSignal {
  symbol: string
  reason: string
}

/** Find a Binance-pair ticker, or fall back to BTC when only an amount is named. */
export function detectMarketSignal(text: string): MarketSignal | null {
  const ticker = text.match(TICKER_PATTERN)?.[1]?.toUpperCase()
  if (ticker && (TICKERS as readonly string[]).includes(ticker)) {
    return { symbol: ticker, reason: `market: ${ticker}` }
  }
  if (AMOUNT_PATTERN.test(text)) return { symbol: 'BTC', reason: 'market: amount' }
  return null
}

function priceText(price: number): string {
  if (price >= 1000) return Math.floor(price).toLocaleString('en-US')
  const digits = price < 100 ? 4 : 2
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  }).format(price)
}

function changeText(changePct: number): string {
  const sign = changePct >= 0 ? '+' : '-'
  return `${sign}${Math.abs(changePct).toFixed(1)}%`
}

/** One glanceable line for the 42-column lens. */
export function formatMarketLine(quote: MarketQuote): string {
  return `${quote.symbol} ${priceText(quote.price)} ${changeText(quote.changePct)} ${quote.source}`
}

/** Short price tag appended to a drafted reply so the write action carries live context. */
export function marketTag(quote: MarketQuote): string {
  return `${quote.symbol} ${priceText(quote.price)} ${changeText(quote.changePct)} 24h`
}

interface BinanceTickerResponse {
  lastPrice?: string
  priceChangePercent?: string
}

const cache = new Map<string, { quote: MarketQuote; expiresAt: number }>()

export function clearMarketCache(): void {
  cache.clear()
}

/** Fetch a live 24h quote from Binance's public REST API, with a short shared cache. */
export async function fetchQuote(
  symbol: string,
  baseUrl = 'https://api.binance.com',
  ttlMs = 30000,
  fetchImpl: typeof fetch = fetch,
): Promise<MarketQuote | null> {
  const key = symbol.toUpperCase()
  const now = Date.now()
  const hit = cache.get(key)
  if (hit && hit.expiresAt > now) return hit.quote
  try {
    const response = await fetchImpl(`${baseUrl}/api/v3/ticker/24hr?symbol=${key}USDT`, {
      signal: AbortSignal.timeout(3500),
    })
    if (!response.ok) throw new Error(`Binance ${response.status}`)
    const body = (await response.json()) as BinanceTickerResponse
    const price = Number(body.lastPrice)
    const changePct = Number(body.priceChangePercent)
    if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(changePct)) throw new Error('Malformed quote')
    const quote: MarketQuote = { symbol: key, price, changePct, source: 'Binance', fetchedAt: Date.now() }
    cache.set(key, { quote, expiresAt: now + ttlMs })
    return quote
  } catch {
    if (hit) return { ...hit.quote, stale: true }
    return null
  }
}
