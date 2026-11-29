export interface BacktestMetrics {
  symbol: string
  interval: string
  candles: number
  trades: number
  wins: number
  winRate: number
  simulatedPct: number
  maxDrawdownPct: number
  lastSignal: 'BUY' | 'SELL' | 'HOLD'
  lastPrice: number
}

type Kline = [number, string, string, string, string, string, ...unknown[]]

function sma(values: number[], period: number, index: number): number | null {
  if (index < period - 1) return null
  let sum = 0
  for (let i = index - period + 1; i <= index; i += 1) sum += values[i]
  return sum / period
}

export function computeBacktest(
  closes: number[],
  symbol = 'BTC',
  interval = '15m',
): BacktestMetrics {
  if (closes.length < 30) throw new Error('Need at least 30 closes for a backtest')
  let position = 0
  let entry = 0
  let trades = 0
  let wins = 0
  let equity = 1
  let peak = 1
  let maxDrawdown = 0
  let lastSignal: BacktestMetrics['lastSignal'] = 'HOLD'

  for (let i = 25; i < closes.length; i += 1) {
    const fast = sma(closes, 7, i)
    const prevFast = sma(closes, 7, i - 1)
    const slow = sma(closes, 25, i)
    const prevSlow = sma(closes, 25, i - 1)
    if (fast === null || slow === null || prevFast === null || prevSlow === null) continue

    if (prevFast <= prevSlow && fast > slow && position === 0) {
      position = 1
      entry = closes[i]
      lastSignal = 'BUY'
      trades += 1
    } else if (prevFast >= prevSlow && fast < slow && position === 1) {
      const ret = closes[i] / entry - 1
      equity *= 1 + ret
      if (ret > 0) wins += 1
      position = 0
      lastSignal = 'SELL'
    }
    peak = Math.max(peak, equity)
    maxDrawdown = Math.max(maxDrawdown, peak - equity)
  }

  const last = closes[closes.length - 1]
  if (position === 1) {
    const unreal = last / entry - 1
    equity *= 1 + unreal
    if (unreal > 0) wins += 1
  }

  return {
    symbol,
    interval,
    candles: closes.length,
    trades,
    wins,
    winRate: trades === 0 ? 0 : Math.round((wins / trades) * 1000) / 10,
    simulatedPct: Math.round((equity - 1) * 10000) / 100,
    maxDrawdownPct: Math.round(maxDrawdown * 10000) / 100,
    lastSignal,
    lastPrice: Math.round(last * 100) / 100,
  }
}

export async function fetchBacktest(
  symbol: string,
  interval = '15m',
  limit = 96,
  baseUrl = 'https://api.binance.com',
  fetchImpl: typeof fetch = fetch,
): Promise<BacktestMetrics> {
  const url = `${baseUrl}/api/v3/klines?symbol=${encodeURIComponent(symbol.toUpperCase())}USDT&interval=${interval}&limit=${limit}`
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(6000) })
  if (!response.ok) throw new Error(`Binance klines ${response.status}`)
  const rows = (await response.json()) as Kline[]
  const closes = rows.map((row) => Number(row[4])).filter((value) => Number.isFinite(value) && value > 0)
  return computeBacktest(closes, symbol.toUpperCase(), interval)
}
