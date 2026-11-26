import type { BacktestMetrics } from './backtest.js'

export interface TradeOption {
  id: 'A' | 'B' | 'C'
  label: string
  action: 'buy' | 'wait' | 'reduce' | 'alert'
  qty: number
}

export interface Interpretation {
  headline: string
  interpretation: string
  confidence: number
  options: TradeOption[]
  source: 'ai' | 'rules'
  safety: string
}

export interface InterpretInput {
  symbol: string
  prompt: string
  metrics: BacktestMetrics
}

export function rulesInterpretation(input: InterpretInput): Interpretation {
  const { metrics, symbol } = input
  const positive = metrics.simulatedPct > 0
  const lowRisk = metrics.maxDrawdownPct < 3
  return {
    headline: positive ? `${symbol} backtest positive` : `${symbol} backtest weak`,
    interpretation: positive
      ? `Simulated ${metrics.simulatedPct > 0 ? '+' : ''}${metrics.simulatedPct}% on ${metrics.trades} trades; drawdown ${metrics.maxDrawdownPct}%.`
      : `Simulated ${metrics.simulatedPct}% on ${metrics.trades} trades; drawdown ${metrics.maxDrawdownPct}%. Caution.`,
    confidence: 0.6,
    options: [
      { id: 'A', label: positive && lowRisk ? `Paper buy 0.05 ${symbol}` : `Paper buy 0.02 ${symbol}`, action: 'buy', qty: positive && lowRisk ? 0.05 : 0.02 },
      { id: 'B', label: 'Wait for next signal', action: 'wait', qty: 0 },
      { id: 'C', label: `Reduce 0.02 ${symbol}`, action: 'reduce', qty: 0.02 },
    ],
    source: 'rules',
    safety: 'PAPER ONLY · NOT ADVICE',
  }
}

function valid(value: unknown): value is Interpretation {
  if (!value || typeof value !== 'object') return false
  const item = value as Partial<Interpretation>
  return typeof item.headline === 'string'
    && typeof item.interpretation === 'string'
    && typeof item.confidence === 'number'
    && Array.isArray(item.options)
    && item.options.length === 3
    && item.options.every((option) => ['A', 'B', 'C'].includes(option.id) && typeof option.label === 'string')
}

export async function interpretBacktest(
  input: InterpretInput,
  apiKey: string,
  model: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Interpretation> {
  const fallback = rulesInterpretation(input)
  if (!apiKey) return fallback
  const metrics = input.metrics
  const system = [
    'You are a paper-trading data interpreter for smart glasses.',
    'Use ONLY the supplied computed metrics. Never invent prices, returns or news.',
    'Explain what the backtest means in at most 18 words. Give exactly three selectable options A, B, C.',
    'This is not financial advice; keep all actions paper-only.',
    'Return strict JSON: {"headline":"...","interpretation":"...","confidence":0.0,"options":[{"id":"A","label":"...","action":"buy","qty":0},{"id":"B","label":"...","action":"wait","qty":0},{"id":"C","label":"...","action":"reduce","qty":0}]}',
  ].join(' ')
  const user = `User asked: ${input.prompt}\nComputed metrics: ${JSON.stringify(metrics)}\nReturn strict JSON only.`
  try {
    const response = await fetchImpl('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 260,
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      }),
      signal: AbortSignal.timeout(9000),
    })
    if (!response.ok) return fallback
    const body = (await response.json()) as { choices?: { message?: { content?: string } }[] }
    const content = body.choices?.[0]?.message?.content ?? ''
    const match = content.match(/\{[\s\S]*\}/)
    if (!match) return fallback
    const parsed = JSON.parse(match[0]) as unknown
    if (!valid(parsed)) return fallback
    return { ...(parsed as Interpretation), source: 'ai', safety: 'PAPER ONLY · NOT ADVICE' }
  } catch {
    return fallback
  }
}
