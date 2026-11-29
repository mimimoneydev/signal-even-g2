import { marketTag } from './market.js'
import type { MarketQuote } from './types.js'

export type Variant = 'default' | 'yes' | 'tomorrow' | 'later' | 'no'

const DAY_PATTERN = /\b(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|next week)\b/i

export function parseVoice(text: string): Variant {
  const value = text.toLowerCase().trim()
  if (!value) return 'default'
  if (/\b(no|nope|decline|can't|cannot)\b/.test(value)) return 'no'
  if (/\b(tomorrow|monday|tuesday|wednesday|thursday|friday|next week)\b/.test(value)) return 'tomorrow'
  if (/\b(later|busy|hold|shortly|in a bit)\b/.test(value)) return 'later'
  if (/\b(yes|yeah|yep|sure|okay|ok|works|agree|approved)\b/.test(value)) return 'yes'
  return 'default'
}

export function makeDraft(sourceText: string, variant: Variant = 'default'): string {
  const matchedDay = sourceText.match(DAY_PATTERN)?.[1]?.toLowerCase()
  const day = matchedDay ? matchedDay[0].toUpperCase() + matchedDay.slice(1) : undefined
  switch (variant) {
    case 'yes':
      return day && day !== 'today' ? `Yes — ${day} works. I'll confirm the details.` : "Yes, that works for me."
    case 'tomorrow':
      return "Tomorrow works — I'll confirm the details then."
    case 'later':
      return "I'm tied up right now — I'll come back to you shortly."
    case 'no':
      return "No, that won't work for me. Let's find another option."
    default:
      return "Got it — I'll take a look and reply properly in a bit."
  }
}

export function variantsFor(sourceText: string): string[] {
  return [
    makeDraft(sourceText, 'default'),
    makeDraft(sourceText, 'yes'),
    makeDraft(sourceText, 'tomorrow'),
    makeDraft(sourceText, 'later'),
    makeDraft(sourceText, 'no'),
  ]
}

/** Embed a live quote in the actual outbound reply, not just in the UI. */
export function withMarket(reply: string, market?: MarketQuote): string {
  if (!market) return reply
  const tag = marketTag(market)
  const base = reply.trim()
  const combined = `${base} (${tag})`
  return combined.length <= 140 ? combined : `${base.slice(0, 140 - tag.length - 3)}... (${tag})`
}

export async function llmDraft(
  sourceText: string,
  apiKey: string,
  model: string,
  contextLines: string[] = [],
): Promise<string | null> {
  if (!apiKey) return null
  const thread = contextLines.length > 0 ? `\n\nRecent thread:\n${contextLines.join('\n')}` : ''
  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 80,
        messages: [
          {
            role: 'system',
            content:
              'You draft one short reply (max 18 words) to the newest chat message. Use the thread only for context. Return strict JSON: {"reply":"..."}. No advice, no signatures.',
          },
          { role: 'user', content: `Newest message: ${sourceText}${thread}` },
        ],
      }),
      signal: AbortSignal.timeout(6000),
    })
    if (!response.ok) return null
    const body = (await response.json()) as { choices?: { message?: { content?: string } }[] }
    const content = body.choices?.[0]?.message?.content ?? ''
    const match = content.match(/\{[\s\S]*"reply"\s*:\s*"([^"]+)"[\s\S]*\}/)
    if (!match) return null
    const reply = match[1].trim()
    return reply.length > 0 && reply.length <= 140 ? reply : null
  } catch {
    return null
  }
}
