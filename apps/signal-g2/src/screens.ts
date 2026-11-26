import type {
  G2Backtest,
  G2Candidate,
  G2Interpretation,
  G2Option,
  G2Session,
} from './types.js'

export type ScreenState =
  | { kind: 'boot' }
  | { kind: 'unpaired'; code: string | null; deviceSuffix: string | null }
  | { kind: 'empty' }
  | { kind: 'idle'; index: number; total: number; candidate: G2Candidate }
  | {
      kind: 'draft'
      index: number
      total: number
      candidate: G2Candidate
      draft: string
      source: 'ai' | 'template'
      heard?: string
    }
  | { kind: 'sent'; text: string; chat: string; entryId: string; canUndo: boolean }
  | { kind: 'undone'; text: string }
  | { kind: 'listening' }
  | { kind: 'session'; session: G2Session; index: number }
  | { kind: 'backtest'; metrics: G2Backtest; symbol: string }
  | { kind: 'aioptions'; interpretation: G2Interpretation; index: number }
  | { kind: 'confirm'; interpretation: G2Interpretation; option: G2Option; price: number }
  | { kind: 'paperorder'; text: string; orderId: string; canUndo: boolean }
  | { kind: 'paperundone'; text: string }
  | { kind: 'digest'; lines: string[] }
  | { kind: 'error'; message: string }

export function wrap(text: string, width = 42, maxLines = 2): string[] {
  const words = String(text).replace(/\s+/g, ' ').trim().split(' ').filter(Boolean)
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (candidate.length <= width) {
      current = candidate
      continue
    }
    if (current) lines.push(current)
    if (word.length > width) {
      lines.push(word.slice(0, width - 3) + '...')
      current = ''
    } else {
      current = word
    }
    if (lines.length >= maxLines) break
  }
  if (current && lines.length < maxLines) lines.push(current)
  if (lines.length === 0) lines.push('')
  return lines.map((line) => line.slice(0, width))
}

function short(value: string, max = 14): string {
  return value.length <= max ? value : value.slice(0, max - 1) + '.'
}

function divider(): string {
  return '-'.repeat(34)
}

function number(value: number): string {
  if (!Number.isFinite(value)) return '0'
  if (Math.abs(value) >= 1000) return Math.floor(value).toLocaleString('en-US')
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value)
}

function signed(value: number): string {
  return `${value >= 0 ? '+' : '-'}${number(Math.abs(value))}`
}

const WHY_LABELS: Record<string, string> = {
  'direct mention': 'mentioned you',
  'reply to you': 'replied to you',
  'your name': 'has your name',
  'question for you': 'asks you a question',
}

export function whyLine(candidate: G2Candidate): string {
  const labels = candidate.reasons.map((reason) => {
    if (WHY_LABELS[reason]) return WHY_LABELS[reason]
    if (reason.startsWith('decision:')) return reason.replace('decision:', 'decision')
    if (reason.startsWith('watch:')) return reason.replace('watch:', 'watch')
    if (reason === 'market: amount') return 'amount'
    if (reason.startsWith('market:')) return `ticker ${reason.slice(7).trim()}`
    return reason
  })
  const unique = labels.filter((label, position) => {
    if (label === 'has your name' && labels.includes('mentioned you')) return false
    return labels.indexOf(label) === position
  })
  return `why: ${short(unique.slice(0, 2).join(' + ') || 'selected chat', 42)}`
}

function marketLine(candidate: G2Candidate): string | null {
  const quote = candidate.market
  if (!quote || !Number.isFinite(quote.price)) return null
  const price = quote.price >= 1000
    ? Math.floor(quote.price).toLocaleString('en-US')
    : new Intl.NumberFormat('en-US', { maximumFractionDigits: quote.price < 100 ? 4 : 2 }).format(quote.price)
  const change = `${quote.changePct >= 0 ? '+' : '-'}${Math.abs(quote.changePct).toFixed(1)}%`
  return `${quote.symbol} ${price} ${change} ${quote.source}${quote.stale ? ' ~' : ''}`
}

function groupedCode(code: string): string {
  const digits = code.replace(/\D/g, '')
  return digits.length === 6 ? `${digits.slice(0, 3)} ${digits.slice(3)}` : digits || 'waiting'
}

export function formatScreen(state: ScreenState): string {
  switch (state.kind) {
    case 'boot':
      return ['SIGNAL', 'Loading trading session...', divider(), 'Hold for digest'].join('\n')

    case 'unpaired':
      return [
        'SIGNAL - PAIR',
        'Send /pair to your bot.',
        `Code: ${groupedCode(state.code ?? '')}`,
        `Device: ${state.deviceSuffix ?? '....'}`,
        divider(),
        'enter both on phone',
        'tap = refresh',
      ].join('\n')

    case 'empty':
      return ['SIGNAL', 'All clear. Nothing needs you.', divider(), 'tap = refresh', 'hold = digest'].join('\n')

    case 'idle': {
      const { candidate, index, total } = state
      return [
        `${total} NEED YOU   ${index + 1}/${total}`,
        `@${short(candidate.message.sender)} - ${short(candidate.message.chatTitle, 16)}`,
        whyLine(candidate),
        ...(marketLine(candidate) ? [marketLine(candidate) as string] : []),
        ...wrap(candidate.message.text, 42, 2).map((line) => `"${line}"`),
        divider(),
        'tap = reply   down = next',
        'up = skip      hold = digest',
      ].join('\n')
    }

    case 'draft': {
      const { candidate, draft, index, total, heard, source } = state
      return [
        `REPLY TO @${short(candidate.message.sender)}  ${index + 1}/${total}`,
        source === 'ai' ? `AI DRAFT from ${candidate.threadCount} msgs` : 'TEMPLATE DRAFT',
        ...(marketLine(candidate) ? [marketLine(candidate) as string] : []),
        ...wrap(draft, 42, 2).map((line) => `> ${line}`),
        ...(heard ? [`heard: ${short(heard, 30)}`] : []),
        divider(),
        'tap / ring = send',
        'down = other draft   up = back',
      ].join('\n')
    }

    case 'sent':
      return [
        '> SENT',
        `@${short(state.chat, 20)}`,
        ...wrap(state.text, 42, 2).map((line) => `"${line}"`),
        divider(),
        state.canUndo ? 'tap = UNDO (3s)' : 'tap = next message',
      ].join('\n')

    case 'undone':
      return [
        '> UNDONE',
        'Reply deleted. Message restored.',
        ...wrap(state.text, 42, 2).map((line) => `"${line}"`),
        divider(),
        'tap = next message',
      ].join('\n')

    case 'listening':
      return ['LISTENING', 'Say: backtest BTC, buy 0.1 SOL', divider(), 'release = interpret'].join('\n')

    case 'session': {
      const { session, index } = state
      const position = session.positions[index] ?? session.positions[0]
      const alert = session.alerts[0]
      return [
        `SESSION ${session.positions.length > 0 ? index + 1 : 0}/${session.positions.length}`,
        `EQUITY ${number(session.equity)}  PnL ${signed(session.pnl)}`,
        position ? `${position.symbol} ${number(position.price)} ${signed(position.changePct)}%` : 'No positions',
        position ? `qty ${position.qty}  val ${number(position.value)}` : 'Paper account ready',
        position ? `avg ${number(position.avgPrice)}  PnL ${signed(position.pnl)}` : '',
        alert ? `ALERT ${alert.symbol} ${alert.direction} ${alert.thresholdPct}%` : 'ALERT: none armed',
        divider(),
        'tap=backtest down=next',
        'hold=voice  d=digest',
      ].filter(Boolean).join('\n')
    }

    case 'backtest': {
      const m = state.metrics
      return [
        `BT ${m.interval} ${m.symbol} ${m.candles}c`,
        `SMA7x25 ${m.trades} trades`,
        `WIN ${m.winRate}%  SIM ${signed(m.simulatedPct)}%`,
        `DD ${m.maxDrawdownPct}%  last ${m.lastSignal}`,
        `px ${number(m.lastPrice)}`,
        divider(),
        'tap=AI view  up=session',
      ].join('\n')
    }

    case 'aioptions': {
      const result = state.interpretation.result
      return [
        `AI READING (${result.confidence.toFixed(2)}) ${result.source === 'ai' ? 'AI' : 'RULES'}`,
        ...wrap(result.interpretation, 42, 2),
        ...result.options.map((option) => `${option.id} ${short(option.label, 38)}`),
        'tap=A  down=B/C  up=back',
        result.safety,
      ].join('\n')
    }

    case 'confirm': {
      const { option, price } = state
      return [
        `CONFIRM ${option.id}`,
        ...wrap(option.label, 42, 1),
        `px ${number(price)}  qty ${option.qty}`,
        divider(),
        'tap=SEND  up=cancel',
        'PAPER ONLY',
      ].join('\n')
    }

    case 'paperorder':
      return [
        '> PAPER ORDER SENT',
        ...wrap(state.text, 42, 2).map((line) => `"${line}"`),
        divider(),
        state.canUndo ? 'tap=UNDO (3s)' : 'tap=session',
      ].join('\n')

    case 'paperundone':
      return [
        '> PAPER CANCELLED',
        ...wrap(state.text, 42, 2).map((line) => `"${line}"`),
        divider(),
        'tap=session',
      ].join('\n')

    case 'digest':
      return ['LATEST CHANNELS', ...state.lines.slice(0, 4).map((line) => short(line, 42)), divider(), 'tap = back'].join('\n')

    case 'error':
      return ['SIGNAL - RETRY', short(state.message, 42), divider(), 'tap = refresh'].join('\n')
  }
}
