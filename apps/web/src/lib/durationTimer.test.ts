import { describe, expect, it } from 'vitest'
import {
  countedSeconds,
  crossedTick,
  defaultDurationTimerSettings,
  loggedSeconds,
} from './durationTimer'

const settings = {
  ...defaultDurationTimerSettings,
  subtractSeconds: 3,
  minimumSeconds: 10,
  ticks: true,
  tickEverySeconds: 60,
}

describe('countedSeconds', () => {
  it('subtracts the fixed start/stop time', () => {
    expect(countedSeconds(20_500, settings)).toBeCloseTo(17.5)
  })
  it('never goes below zero', () => {
    expect(countedSeconds(1_000, settings)).toBe(0)
  })
})

describe('loggedSeconds', () => {
  it('logs whole counted seconds', () => {
    expect(loggedSeconds(75_900, settings)).toBe(72)
  })
  it('drops a run shorter than the minimum', () => {
    expect(loggedSeconds(12_000, settings)).toBeNull()
  })
  it('counts a run of exactly the minimum', () => {
    expect(loggedSeconds(13_000, settings)).toBe(10)
  })
  it('drops a run under a second even without a minimum', () => {
    expect(loggedSeconds(500, defaultDurationTimerSettings)).toBeNull()
  })
})

describe('crossedTick', () => {
  it('ticks once per interval', () => {
    expect(crossedTick(59.9, 60.1, settings)).toBe(true)
    expect(crossedTick(60.1, 60.3, settings)).toBe(false)
    expect(crossedTick(119.95, 120, settings)).toBe(true)
  })
  it('stays quiet when ticks are off', () => {
    expect(crossedTick(59.9, 60.1, { ...settings, ticks: false })).toBe(false)
  })
})
