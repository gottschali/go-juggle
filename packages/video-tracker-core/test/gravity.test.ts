import { describe, expect, it } from 'vitest'
import { GravityObserver } from '../src/gravity'
import { poseAtTimes } from '../src/hands'

const G = 1000

/** Feeds a ball in free fall, one frame in `step` seconds, and returns what estimate gave per frame. */
function fall(fps: number, frames: number): (number | undefined)[] {
  const obs = new GravityObserver(0.12, 30)
  const out: (number | undefined)[] = []
  for (let k = 0; k < frames; k++) {
    const t = k / fps
    obs.push(t, 0.5 * G * t * t)
    out.push(obs.estimate(G * 1.3, 0.2 * G))
  }
  return out
}

describe('GravityObserver', () => {
  it('gives no observation before it has a sample', () => {
    expect(fall(60, 3).every((v) => v === undefined)).toBe(true)
  })

  it('gives each peak once rather than repeating a cached one', () => {
    const given = fall(60, 40).filter((v) => v !== undefined)
    expect(given.length).toBeGreaterThan(3)
    expect(given.length).toBeLessThan(15)
  })

  it('still observes at 20 frames a second', () => {
    expect(fall(20, 20).some((v) => v !== undefined)).toBe(true)
  })
})

describe('poseAtTimes', () => {
  it('keeps a hand seen at one end of the interval', () => {
    const [mid] = poseAtTimes([{ t: 0, left: { x: 0, y: 0 } }, { t: 0.1 }], [0.03])
    expect(mid.left).toEqual({ x: 0, y: 0 })
  })
})
