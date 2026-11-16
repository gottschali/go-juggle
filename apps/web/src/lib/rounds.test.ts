import { describe, expect, it } from 'vitest'
import { parseCatches } from './rounds'

describe('parseCatches', () => {
  it('reads plain catches', () => {
    expect(parseCatches('36', 3)).toEqual({ value: 36 })
    expect(parseCatches(' 7 ')).toEqual({ value: 7 })
  })

  it('multiplies rounds by the catches in one', () => {
    expect(parseCatches('12r', 3)).toEqual({ value: 36, rounds: 12 })
    expect(parseCatches('5 R', 4)).toEqual({ value: 20, rounds: 5 })
  })

  it('needs a pattern for rounds', () => {
    expect(parseCatches('12r').value).toBe('')
    expect(parseCatches('12r').error).toBeTruthy()
  })

  it('reads a time ending in s as seconds, not catches', () => {
    expect(parseCatches('90s', 3)).toEqual({ value: '', seconds: 90 })
    expect(parseCatches('1m 30s')).toEqual({ value: '', seconds: 90 })
    expect(parseCatches('2M5S')).toEqual({ value: '', seconds: 125 })
    // On the way to "1m30s": not yet a time, and not catches either.
    expect(parseCatches('1m3').error).toBeTruthy()
  })

  it('is empty for nothing and flags anything else', () => {
    expect(parseCatches('', 3)).toEqual({ value: '' })
    expect(parseCatches('12x', 3).error).toBeTruthy()
    expect(parseCatches('r', 3).error).toBeTruthy()
  })
})
