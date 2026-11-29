import { detectMarketSignal } from './market.js'
import type { IncomingMessage } from './types.js'

export interface Evaluation {
  score: number
  reasons: string[]
}

const DECISION_WORDS = ['ship', 'shipping', 'launch', 'deadline', 'decision', 'decide', 'vote', 'approve', 'blocker', 'deploy', 'price', 'confirm']

export function evaluateMessage(
  message: IncomingMessage,
  meHandle: string,
  watchwords: string[] = [],
): Evaluation {
  const text = message.text.toLowerCase()
  const me = meHandle.toLowerCase()
  let score = 0
  const reasons: string[] = []

  if (!text.trim() || text.startsWith('/')) return { score: 0, reasons: [] }
  if (message.sender.toLowerCase() === me) return { score: 0, reasons: [] }

  if (me && new RegExp(`@${escapeRegExp(me)}\\b`).test(text)) {
    score += 60
    reasons.push('direct mention')
  }
  if (message.replyToSender && message.replyToSender.toLowerCase() === me) {
    score += 55
    reasons.push('reply to you')
  }
  if (me && new RegExp(`\\b${escapeRegExp(me)}\\b`).test(text)) {
    score += 30
    reasons.push('your name')
  }
  if (text.includes('?') && (/\byou\b/.test(text) || (me && text.includes(me)))) {
    score += 30
    reasons.push('question for you')
  }

  const decisions = DECISION_WORDS.filter((word) => new RegExp(`\\b${word}\\b`).test(text))
  if (decisions.length > 0) {
    score += Math.min(30, decisions.length * 15)
    reasons.push(`decision: ${decisions[0]}`)
  }

  const matchedWatch = watchwords.filter((word) => word && text.includes(word.toLowerCase()))
  if (matchedWatch.length > 0) {
    score += Math.min(30, matchedWatch.length * 20)
    reasons.push(`watch: ${matchedWatch[0]}`)
  }

  const market = detectMarketSignal(message.text)
  if (market) {
    score += 20
    reasons.push(market.reason)
  }

  const wordCount = text.split(/\s+/).filter(Boolean).length
  if (score === 0 && wordCount < 4) return { score: 0, reasons: [] }

  return { score: Math.min(100, score), reasons }
}

export interface RankedMessage {
  message: IncomingMessage
  score: number
  reasons: string[]
}

export function selectMessages(
  messages: IncomingMessage[],
  meHandle: string,
  limit = 5,
  watchwords: string[] = [],
): RankedMessage[] {
  const ranked: RankedMessage[] = []
  const seenChats = new Set<string>()

  for (const message of messages) {
    const evaluation = evaluateMessage(message, meHandle, watchwords)
    if (evaluation.score < 45) continue
    if (seenChats.has(message.chatId)) continue
    seenChats.add(message.chatId)
    ranked.push({ message, score: evaluation.score, reasons: evaluation.reasons })
  }

  return ranked.sort((a, b) => b.score - a.score || b.message.ts - a.message.ts).slice(0, limit)
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
