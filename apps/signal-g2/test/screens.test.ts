import { describe, expect, it } from 'vitest'
import { formatScreen, whyLine } from '../src/screens.js'
import type { G2Backtest, G2Candidate, G2Interpretation, G2Session } from '../src/types.js'

const candidate: G2Candidate = {
  id: 'm1',
  message: {
    id: 'm1',
    chatId: 'c1',
    chatTitle: '#launch',
    sender: 'ana',
    text: '@mike can we ship Friday? I need a decision, please.',
    ts: 1,
  },
  score: 90,
  reasons: ['direct mention', 'decision: ship'],
  draft: 'Friday works - I will own the deploy.',
  variants: ['Friday works - I will own the deploy.', 'Yes, that works for me.'],
  draftSource: 'ai',
  threadCount: 3,
}

const marketCandidate: G2Candidate = {
  ...candidate,
  id: 'm2',
  reasons: ['direct mention', 'market: BTC'],
  market: { symbol: 'BTC', price: 67412.5, changePct: 1.8, source: 'Binance', fetchedAt: 1 },
}

const session: G2Session = {
  token: 'device',
  deviceSuffix: 'VICE',
  equity: 10240,
  pnl: 84,
  positions: [{
    symbol: 'BTC', qty: 0.05, avgPrice: 58000, price: 59166, changePct: 1.2, value: 2958, pnl: 58,
  }],
  alerts: [{ id: 'a1', symbol: 'SOL', direction: 'below', thresholdPct: 3 }],
  triggeredAlerts: 0,
}

const metrics: G2Backtest = {
  symbol: 'BTC', interval: '15m', candles: 96, trades: 12, wins: 7, winRate: 58.3,
  simulatedPct: 3.4, maxDrawdownPct: 2.1, lastSignal: 'BUY', lastPrice: 59166,
}

const interpretation: G2Interpretation = {
  id: 'ai-1',
  symbol: 'BTC',
  prompt: 'backtest BTC',
  metrics,
  result: {
    headline: 'Trend positive',
    interpretation: 'Backtest shows steady gains with contained drawdown.',
    confidence: 0.92,
    options: [
      { id: 'A', label: 'Paper buy 0.05 BTC', action: 'buy', qty: 0.05 },
      { id: 'B', label: 'Wait', action: 'wait', qty: 0 },
      { id: 'C', label: 'Reduce 0.02 BTC', action: 'reduce', qty: 0.02 },
    ],
    source: 'ai',
    safety: 'PAPER ONLY · NOT ADVICE',
  },
  ts: 1,
}

describe('G2 screen formatter', () => {
  it('fits the 576x288 display', () => {
    const states = [
      { kind: 'boot' as const },
      { kind: 'unpaired' as const, code: '123456', deviceSuffix: 'AB12' },
      { kind: 'empty' as const },
      { kind: 'idle' as const, index: 0, total: 2, candidate },
      {
        kind: 'draft' as const,
        index: 0,
        total: 2,
        candidate,
        draft: candidate.draft,
        source: 'ai' as const,
      },
      { kind: 'sent' as const, text: candidate.draft, chat: '#launch', entryId: 'out-1', canUndo: true },
      { kind: 'undone' as const, text: candidate.draft },
      { kind: 'session' as const, session, index: 0 },
      { kind: 'backtest' as const, metrics, symbol: 'BTC' },
      { kind: 'aioptions' as const, interpretation, index: 0 },
      { kind: 'confirm' as const, interpretation, option: interpretation.result.options[0], price: 59166 },
      { kind: 'paperorder' as const, text: 'PAPER ORDER BUY 0.05 BTC @59,166', orderId: 'ord-1', canUndo: true },
      { kind: 'paperundone' as const, text: 'PAPER ORDER BUY 0.05 BTC @59,166' },
      { kind: 'digest' as const, lines: ['#launch: 3 new', '#ops: 2 new'] },
      { kind: 'error' as const, message: 'Backend unavailable' },
    ]
    for (const state of states) {
      const screen = formatScreen(state)
      expect(screen.length).toBeLessThan(400)
      expect(screen.split('\n').length).toBeLessThanOrEqual(10)
      for (const line of screen.split('\n')) expect(line.length).toBeLessThanOrEqual(46)
    }
  })

  it('shows why a message was selected', () => {
    expect(whyLine(candidate)).toContain('mentioned you')
    const idle = formatScreen({ kind: 'idle', index: 0, total: 2, candidate })
    expect(idle).toContain('2 NEED YOU')
    expect(idle).toContain('why: mentioned you')
    expect(idle).toContain('tap = reply')
  })

  it('shows AI draft provenance and the undo window', () => {
    const draft = formatScreen({ kind: 'draft', index: 0, total: 2, candidate, draft: candidate.draft, source: 'ai' })
    expect(draft).toContain('AI DRAFT from 3 msgs')
    expect(draft).toContain('tap / ring = send')
    const sent = formatScreen({ kind: 'sent', text: candidate.draft, chat: '#launch', entryId: 'out-1', canUndo: true })
    expect(sent).toContain('tap = UNDO (3s)')
  })

  it('shows the live Binance line and keeps the why line', () => {
    const idle = formatScreen({ kind: 'idle', index: 0, total: 1, candidate: marketCandidate })
    expect(idle).toContain('why: mentioned you + ticker BTC')
    expect(idle).toContain('BTC 67,412 +1.8% Binance')
    const draft = formatScreen({
      kind: 'draft', index: 0, total: 1, candidate: marketCandidate,
      draft: marketCandidate.draft, source: 'template',
    })
    expect(draft).toContain('BTC 67,412 +1.8% Binance')
  })

  it('presents the exchange session, backtest and AI options', () => {
    const sessionScreen = formatScreen({ kind: 'session', session, index: 0 })
    expect(sessionScreen).toContain('SESSION 1/1')
    expect(sessionScreen).toContain('EQUITY 10,240')
    expect(sessionScreen).toContain('tap=backtest')
    const backtestScreen = formatScreen({ kind: 'backtest', metrics, symbol: 'BTC' })
    expect(backtestScreen).toContain('WIN 58.3%  SIM +3.4%')
    expect(backtestScreen).toContain('tap=AI view')
    const optionsScreen = formatScreen({ kind: 'aioptions', interpretation, index: 0 })
    expect(optionsScreen).toContain('AI READING (0.92) AI')
    expect(optionsScreen).toContain('A Paper buy 0.05 BTC')
    expect(optionsScreen).toContain('PAPER ONLY · NOT ADVICE')
    const rulesScreen = formatScreen({
      kind: 'aioptions',
      interpretation: {
        ...interpretation,
        result: { ...interpretation.result, source: 'rules' },
      },
      index: 0,
    })
    expect(rulesScreen).toContain('AI READING (0.92) RULES')
    expect(rulesScreen).toContain('PAPER ONLY · NOT ADVICE')
    const sent = formatScreen({ kind: 'paperorder', text: 'PAPER ORDER BUY 0.05 BTC', orderId: 'ord-1', canUndo: true })
    expect(sent).toContain('tap=UNDO (3s)')
  })

  it('shows the pairing code and device suffix on glasses', () => {
    const pairing = formatScreen({ kind: 'unpaired', code: '123456', deviceSuffix: 'AB12' })
    expect(pairing).toContain('Code: 123 456')
    expect(pairing).toContain('Device: AB12')
  })
})
