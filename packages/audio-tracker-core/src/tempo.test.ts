import { describe, expect, test } from 'vitest'
import { FRAME_SEC } from './features'
import { TempoEstimator } from './tempo'

/** Onset strengths with a spike of the given height every `period` frames. */
function estimate(frames: number, period: number, height: (beat: number) => number = () => 100) {
  const tempo = new TempoEstimator()
  let next = 0
  let beat = 0
  for (let i = 0; i < frames; i++) {
    const spike = i === Math.round(next)
    tempo.push(spike ? height(beat) : 5 + ((i * 7) % 3))
    if (spike) {
      next += period
      beat += 1
    }
  }
  return tempo.catchesPerSecond()
}

describe('TempoEstimator', () => {
  test.each([8, 12.5, 20.3, 33])('finds a catch every %s frames', (period) => {
    const rate = estimate(600, period)
    expect(rate).not.toBeNull()
    expect(rate! * period * FRAME_SEC).toBeCloseTo(1, 1)
  })

  test('takes the beat, not every second catch, when one hand is louder', () => {
    const rate = estimate(600, 20, (beat) => (beat % 2 ? 60 : 100))
    expect(rate! * 20 * FRAME_SEC).toBeCloseTo(1, 1)
  })

  test('measures a run of only a few catches', () => {
    const rate = estimate(110, 21)
    expect(rate! * 21 * FRAME_SEC).toBeCloseTo(1, 1)
  })

  test('has no answer without a rhythm', () => {
    const tempo = new TempoEstimator()
    expect(tempo.catchesPerSecond()).toBeNull()
    for (let i = 0; i < 400; i++) tempo.push(10)
    expect(tempo.catchesPerSecond()).toBeNull()
  })
})
