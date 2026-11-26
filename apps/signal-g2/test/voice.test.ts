import { describe, expect, it } from 'vitest'
import { parseVariant } from '../src/voice.js'

describe('voice shortcuts', () => {
  it('maps short phrases to reply variants', () => {
    expect(parseVariant('yes')).toBe('yes')
    expect(parseVariant('tomorrow')).toBe('tomorrow')
    expect(parseVariant('later')).toBe('later')
    expect(parseVariant('no')).toBe('no')
    expect(parseVariant('hmm')).toBe('default')
  })
})
