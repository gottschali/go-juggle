import { describe, expect, it } from 'vitest'
import { ballPosition, handPosition, HOLD_BEATS, physicsBeatSeconds, STAGE } from './stage'

const flight = (throwBeat: number, height: number) => ({
  id: 0,
  throwBeat,
  landBeat: throwBeat + height,
})
const beatSeconds = physicsBeatSeconds(5)

describe('ballPosition', () => {
  it('starts at the throwing hand and ends at the catching hand', () => {
    const f = flight(0, 3)
    const start = ballPosition(f, 0, beatSeconds)
    const end = ballPosition(f, 3 - HOLD_BEATS, beatSeconds)
    // A 3 crosses over: hand 0 (+x) to hand 1 (-x).
    expect(start.x).toBeGreaterThan(0)
    expect(end.x).toBeLessThan(0)
  })

  it('goes up and comes back down at the catch height', () => {
    const f = flight(0, 4)
    const start = ballPosition(f, 0, beatSeconds)
    const mid = ballPosition(f, (4 - HOLD_BEATS) / 2, beatSeconds)
    const end = ballPosition(f, 4 - HOLD_BEATS, beatSeconds)
    expect(mid.z).toBeGreaterThan(start.z)
    expect(end.z).toBeCloseTo(start.z)
  })

  it('rests in the catching hand until it is thrown again', () => {
    const f = flight(0, 3)
    const waiting = ballPosition(f, 3.4, beatSeconds)
    expect(waiting).toEqual(ballPosition(f, 3, beatSeconds))
  })

  it('rises higher the higher the throw, the highest just fitting the stage', () => {
    const apex = (h: number) => ballPosition(flight(0, h), (h - HOLD_BEATS) / 2, beatSeconds).z
    expect(apex(5)).toBeGreaterThan(apex(4))
    expect(apex(4)).toBeGreaterThan(apex(3))
    expect(apex(5)).toBeLessThan(STAGE.zMax)
    expect(apex(5)).toBeGreaterThan(STAGE.zMax - 60)
  })

  it('plays the same on the left hand and before the first beat', () => {
    expect(ballPosition(flight(-1, 3), -1, beatSeconds).x).toBeLessThan(0)
    expect(handPosition(0).x).toBeGreaterThan(0)
    expect(handPosition(1).x).toBeLessThan(0)
  })
})
