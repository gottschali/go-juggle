import { describe, expect, it } from 'vitest'
import { advanceStart, atRest, startClock } from './start'
import type { Sim } from './types'

const sim = { handSegs: [[{ t0: -1 }], [{ t0: 0 }]] } as unknown as Sim

describe('a start clock', () => {
  it('holds the props at rest first, then lets the beats pass', () => {
    const clock = startClock(sim)
    advanceStart(clock, 0.7, 4)
    expect([atRest(clock), clock.beat]).toEqual([true, -1])
    advanceStart(clock, 0.7, 4)
    expect(atRest(clock)).toBe(false)
    expect(clock.beat).toBeCloseTo(-1 + 0.5 * 4)
  })
})
