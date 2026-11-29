import { afterEach, describe, expect, it, vi } from 'vitest'
import { llmDraft } from '../src/drafts.js'
import { Store } from '../src/store.js'
import type { AppConfig } from '../src/types.js'

afterEach(() => vi.unstubAllGlobals())

const aiConfig: AppConfig = {
  port: 0,
  mode: 'mock',
  botToken: '',
  webhookSecret: '',
  meHandle: 'mike',
  chatIds: [],
  openRouterKey: 'test-key',
  openRouterModel: 'test-model',
  sttKey: '',
  pairingTtlMs: 600000,
  binanceBaseUrl: 'https://api.binance.com',
  marketTtlMs: 30000,
  paperclipSecret: 'test-paperclip-secret',
  dbFile: ':memory:',
}

function stubOpenRouter(reply: string): void {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
    choices: [{ message: { content: `{"reply":"${reply}"}` } }],
  }), { status: 200 })))
}

describe('AI drafting with fallback', () => {
  it('uses recent thread context when a key is available', async () => {
    stubOpenRouter("Ship Friday - I'll own the deploy.")
    const draft = await llmDraft('@mike can we ship Friday?', 'test-key', 'test-model', ['ana: the client asked today'])
    expect(draft).toBe("Ship Friday - I'll own the deploy.")
  })

  it('marks a candidate as AI drafted and keeps template variants', async () => {
    stubOpenRouter("Friday works - I'll handle the deploy.")
    const store = new Store(aiConfig)
    store.pairDevice('device')
    const candidate = store.addMessage({
      id: 'm1',
      chatId: 'c1',
      chatTitle: '#launch',
      sender: 'ana',
      text: '@mike can we ship Friday?',
      ts: Date.now(),
    }, 'device')
    expect(candidate?.draftSource).toBe('template')

    const scopedId = candidate?.id ?? 'm1'
    const aiDraft = await store.redraft(scopedId, 'device')
    const enriched = store.getCandidate(scopedId, 'device')
    expect(aiDraft).toBe("Friday works - I'll handle the deploy.")
    expect(enriched?.draftSource).toBe('ai')
    expect(enriched?.threadCount).toBeGreaterThanOrEqual(1)
    expect(enriched?.variants).toHaveLength(5)
    expect(enriched?.variants[0]).toBe(aiDraft)
  })

  it('falls back to templates when the model call fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })))
    const draft = await llmDraft('hello', 'test-key', 'test-model')
    expect(draft).toBeNull()
  })
})
