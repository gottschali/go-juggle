import { describe, expect, it } from 'vitest'
import { heightToFrequency } from './metronome'

describe('heightToFrequency', () => {
  it('returns 0 (silent) for a rest', () => {
    expect(heightToFrequency(0)).toBe(0)
  })

  it('is strictly increasing in throw height', () => {
    for (let h = 1; h < 12; h++) {
      expect(heightToFrequency(h + 1)).toBeGreaterThan(heightToFrequency(h))
    }
  })

  it('maps distinct heights to distinct positive frequencies', () => {
    const freqs = [1, 3, 5, 7, 9].map(heightToFrequency)
    expect(new Set(freqs).size).toBe(freqs.length)
    freqs.forEach((f) => expect(f).toBeGreaterThan(0))
  })
})
