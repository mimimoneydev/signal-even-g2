import { describe, expect, it } from 'vitest'
import { evaluateMessage, selectMessages } from '../src/filter.js'
import type { IncomingMessage } from '../src/types.js'

function message(overrides: Partial<IncomingMessage> = {}): IncomingMessage {
  return {
    id: 'm1',
    chatId: 'c1',
    chatTitle: '#launch',
    sender: 'ana',
    text: 'Hello team',
    ts: 1,
    ...overrides,
  }
}

describe('Signal attention filter', () => {
  it('flags a direct mention', () => {
    const result = evaluateMessage(message({ text: '@mike can we ship Friday?' }), 'mike')
    expect(result.score).toBeGreaterThanOrEqual(45)
    expect(result.reasons).toContain('direct mention')
  })

  it('flags a reply to you', () => {
    const result = evaluateMessage(message({ text: 'Can you review this?', replyToSender: 'mike' }), 'mike')
    expect(result.score).toBeGreaterThanOrEqual(45)
    expect(result.reasons).toContain('reply to you')
  })

  it('ignores noise and your own messages', () => {
    expect(evaluateMessage(message({ text: 'lol' }), 'mike').score).toBe(0)
    expect(evaluateMessage(message({ text: '@mike ship it', sender: 'mike' }), 'mike').score).toBe(0)
    expect(evaluateMessage(message({ text: '/pair' }), 'mike').score).toBe(0)
  })

  it('ranks, deduplicates per chat and limits to five', () => {
    const messages = [
      message({ id: 'a', chatId: 'c1', text: 'just chatting here' }),
      message({ id: 'b', chatId: 'c2', text: '@mike decision needed on launch' }),
      message({ id: 'c', chatId: 'c2', text: '@mike second message same chat' }),
      message({ id: 'd', chatId: 'c3', text: '@mike can you confirm the price?' }),
    ]
    const selected = selectMessages(messages, 'mike', 5)
    expect(selected.map((item) => item.message.id)).toEqual(['b', 'd'])
    expect(selected[0].score).toBeGreaterThanOrEqual(selected[1].score)
  })
})
