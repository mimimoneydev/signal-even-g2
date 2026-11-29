import { afterEach, describe, expect, it, vi } from 'vitest'
import { Store } from '../src/store.js'
import { createAdapter } from '../src/telegram.js'
import type { AppConfig } from '../src/types.js'

const config: AppConfig = {
  port: 0,
  mode: 'real',
  botToken: 'fake-token',
  webhookSecret: 'secret',
  meHandle: 'mike',
  chatIds: [],
  openRouterKey: '',
  openRouterModel: 'test',
  sttKey: '',
  pairingTtlMs: 600000,
  binanceBaseUrl: 'https://api.binance.com',
  marketTtlMs: 30000,
  paperclipSecret: 'test-paperclip-secret',
  dbFile: ':memory:',
}

afterEach(() => vi.unstubAllGlobals())

describe('Telegram webhook adapter', () => {
  it('replies to /pair with a six-digit code', async () => {
    const posts: { url: string; body: { text?: string } }[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      posts.push({ url, body: JSON.parse(String(init.body)) as { text?: string } })
      return new Response(JSON.stringify({ result: { message_id: 1 } }), { status: 200 })
    }))

    const store = new Store(config)
    const adapter = createAdapter(config, store)
    adapter.handleUpdate({
      message: {
        message_id: 1,
        chat: { id: 42 },
        from: { username: 'mike' },
        text: '/pair',
        date: 1700000000,
      },
    })
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(posts).toHaveLength(1)
    expect(posts[0].url).toContain('botfake-token/sendMessage')
    expect(posts[0].body.text).toMatch(/\d{6}/)
  })

  it('turns a real group update into a ranked candidate', () => {
    const store = new Store(config)
    store.pairDevice('device')
    const adapter = createAdapter(config, store)
    adapter.handleUpdate({
      message: {
        message_id: 7,
        chat: { id: 42, title: '#launch' },
        from: { username: 'ana' },
        text: '@mike can we ship Friday?',
        date: 1700000000,
      },
    })

    const queue = store.getQueue('device')
    expect(queue.candidates).toHaveLength(1)
    expect(queue.candidates[0].message.chatTitle).toBe('#launch')
    expect(queue.candidates[0].score).toBeGreaterThanOrEqual(45)
  })
})
