import { describe, expect, it } from 'vitest'
import { isSingleGrapheme, truncate } from './text'

describe('truncate', () => {
  it('leaves short text alone', () => {
    expect(truncate('4b Shower', 25)).toBe('4b Shower')
    expect(truncate('x'.repeat(25), 25)).toBe('x'.repeat(25))
  })
  it('cuts long text to the limit, ending in an ellipsis', () => {
    const cut = truncate('3 ball one-handed reverse cascade', 25)
    expect(cut).toBe('3 ball one-handed reve...')
    expect(cut).toHaveLength(25)
  })
})

describe('isSingleGrapheme', () => {
  it('accepts one character or emoji', () => {
    for (const s of ['🎯', 'A', '👨‍👩‍👧', '🇨🇭', '❤️']) expect(isSingleGrapheme(s)).toBe(true)
  })

  it('rejects empty, blank and longer text', () => {
    for (const s of ['', ' ', 'ab', '🎯🎯']) expect(isSingleGrapheme(s)).toBe(false)
  })
})
