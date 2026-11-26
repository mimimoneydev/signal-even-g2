import { describe, expect, it } from 'vitest'
import { llmDraft, makeDraft, parseVoice, variantsFor } from '../src/drafts.js'

describe('Signal draft engine', () => {
  it('parses short voice commands', () => {
    expect(parseVoice('yes')).toBe('yes')
    expect(parseVoice('tomorrow works')).toBe('tomorrow')
    expect(parseVoice('ask me later')).toBe('later')
    expect(parseVoice('no')).toBe('no')
    expect(parseVoice('something else')).toBe('default')
  })

  it('keeps replies short and glanceable', () => {
    const variants = variantsFor('@mike can we ship Friday?')
    expect(variants).toHaveLength(5)
    for (const variant of variants) expect(variant.length).toBeLessThanOrEqual(140)
    expect(variants[1].toLowerCase()).toContain('friday')
  })

  it('falls back when no LLM key is configured', async () => {
    expect(await llmDraft('hello', '', 'model')).toBeNull()
    expect(makeDraft('hello', 'yes')).toContain('Yes')
  })
})
