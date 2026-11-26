export interface G2Message {
  id: string
  chatId: string
  chatTitle: string
  sender: string
  text: string
  ts: number
  replyToSender?: string
}

export interface G2MarketQuote {
  symbol: string
  price: number
  changePct: number
  source: string
  fetchedAt: number
  stale?: boolean
}

export interface G2Candidate {
  id: string
  message: G2Message
  score: number
  reasons: string[]
  draft: string
  variants: string[]
  draftSource: 'ai' | 'template'
  threadCount: number
  market?: G2MarketQuote
}

export interface G2Queue {
  paired: boolean
  deviceId: string
  deviceSuffix: string
  mode: 'mock' | 'real'
  candidates: G2Candidate[]
  digest: string[]
  stats: { pending: number; sent: number; dismissed: number }
}

export type Variant = 'default' | 'yes' | 'tomorrow' | 'later' | 'no'

export interface G2Position {
  symbol: string
  qty: number
  avgPrice: number
  price: number
  changePct: number
  value: number
  pnl: number
}

export interface G2Session {
  token: string
  deviceSuffix: string
  equity: number
  pnl: number
  positions: G2Position[]
  alerts: { id: string; symbol: string; direction: 'above' | 'below'; thresholdPct: number }[]
  triggeredAlerts: number
}

export interface G2Backtest {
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

export interface G2Option {
  id: 'A' | 'B' | 'C'
  label: string
  action: 'buy' | 'wait' | 'reduce' | 'alert'
  qty: number
}

export interface G2Interpretation {
  id: string
  symbol: string
  prompt: string
  metrics: G2Backtest
  result: {
    headline: string
    interpretation: string
    confidence: number
    options: G2Option[]
    source: 'ai' | 'rules'
    safety: string
  }
  ts: number
}
