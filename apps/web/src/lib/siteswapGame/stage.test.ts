import { describe, expect, it } from 'vitest'
import {
  ballPosition,
  fallenPosition,
  FLOOR_Z,
  handPosition,
  HOLD_BEATS,
  physicsBeatSeconds,
  STAGE,
} from './stage'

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
    expect(handPosition(0, 0).x).toBeGreaterThan(0)
    expect(handPosition(1, 1).x).toBeLessThan(0)
  })
})

describe('the dwell', () => {
  it('scoops the ball below the line from catch to throw', () => {
    const f = flight(0, 3)
    const caught = 3 - HOLD_BEATS
    const start = ballPosition(f, caught, beatSeconds)
    const end = ballPosition(f, 3, beatSeconds)
    const mid = ballPosition(f, caught + HOLD_BEATS / 2, beatSeconds)
    expect(mid.z).toBeLessThan((start.z + end.z) / 2 - 5)
  })

  it('carries the hand with the ball it holds', () => {
    const f = flight(0, 3)
    const at = 3 - HOLD_BEATS / 2
    const ball = ballPosition(f, at, beatSeconds)
    const hand = handPosition(1, at)
    expect(hand.x).toBeCloseTo(ball.x)
    expect(hand.z).toBeCloseTo(ball.z)
  })
})

describe('the hands', () => {
  it('move smoothly, with no jump from one frame to the next', () => {
    for (const hand of [0, 1] as const) {
      let prev = handPosition(hand, 0)
      for (let beat = 0.013; beat < 8; beat += 0.013) {
        const next = handPosition(hand, beat)
        expect(Math.hypot(next.x - prev.x, next.z - prev.z)).toBeLessThan(5)
        prev = next
      }
    }
  })
})

describe('a drop', () => {
  it('lets a ball nobody caught fall to the floor and stay there', () => {
    const f = flight(0, 3)
    const caught = 3 - HOLD_BEATS
    expect(fallenPosition(f, caught - 0.5, beatSeconds)).toEqual(
      ballPosition(f, caught - 0.5, beatSeconds),
    )
    const later = fallenPosition(f, caught + 3, beatSeconds)
    expect(later.z).toBe(FLOOR_Z)
    expect(fallenPosition(f, caught + 4, beatSeconds)).toEqual(later)
    expect(later.x).toBeGreaterThan(STAGE.xMin)
    expect(later.x).toBeLessThan(STAGE.xMax)
  })

  it('keeps a caught ball in the hand as the hand moves on', () => {
    const f = flight(0, 3)
    const hand = handPosition(1, 4.3)
    const ball = ballPosition(f, 4.3, beatSeconds, true)
    expect(ball.x).toBeCloseTo(hand.x)
    expect(ball.z).toBeCloseTo(hand.z)
  })
})
