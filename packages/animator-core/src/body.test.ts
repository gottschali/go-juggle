import { describe, expect, it } from 'vitest'
import {
  BODY,
  HAND_HOME_Z,
  HUMAN_PROPORTIONS,
  bodyFor,
  reachingShoulder,
  IK_MARGIN_CM,
} from './body'
import type { Vec3 } from './types'

const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

describe('body model', () => {
  it('stacks the vertical proportions to the full height', () => {
    const p = HUMAN_PROPORTIONS
    expect(p.legs + p.trunk + p.neck + p.head).toBeCloseTo(1, 9)
    expect(BODY.topZ).toBeCloseTo(BODY.height, 9)
  })

  it('puts the hands home in the juggling plane at HAND_HOME_Z: upper arm down, forearm forward', () => {
    for (const hand of [0, 1]) {
      const [sx, sy, sz] = BODY.shoulders[hand]
      const [hx, hy, hz] = BODY.handHome[hand]
      expect([hx, hy]).toEqual([sx, 0])
      expect(hz).toBeCloseTo(HAND_HOME_Z, 9)
      expect(sz - BODY.upperArm).toBeCloseTo(HAND_HOME_Z, 9)
      expect(sy + BODY.forearm).toBeCloseTo(0, 9)
    }
  })

  it('is a plausible adult', () => {
    expect(BODY.height).toBeGreaterThan(150)
    expect(BODY.height).toBeLessThan(190)
  })

  it('keeps the hands pinned when a proportion changes, rescaling the rest', () => {
    const longLegs = bodyFor({ ...HUMAN_PROPORTIONS, legs: 0.56, trunk: 0.258 })
    for (const [, y, z] of longLegs.handHome) {
      expect(y).toBe(0)
      expect(z).toBeCloseTo(HAND_HOME_Z, 9)
    }
    expect(longLegs.hipZ).toBeGreaterThan(BODY.hipZ)
  })
})

describe('reachingShoulder', () => {
  const rest = BODY.shoulders[0]
  const arm = BODY.upperArm + BODY.forearm - IK_MARGIN_CM

  it('stays at rest while the arm is well bent', () => {
    expect(reachingShoulder(rest, BODY.handHome[0])).toBe(rest)
  })

  it('moves toward a far target far enough, up to shoulderReach', () => {
    const near: Vec3 = [rest[0], rest[1] + arm + 3, rest[2]]
    expect(dist(reachingShoulder(rest, near), near)).toBeLessThanOrEqual(arm)
    const far: Vec3 = [rest[0], rest[1] + arm + 100, rest[2]]
    expect(dist(reachingShoulder(rest, far), rest)).toBeCloseTo(BODY.shoulderReach, 9)
  })

  it('barely goes down to a low target, without a jolt, and still gets it in reach', () => {
    // straight away from the shoulder, forward and 60 degrees down, a millimeter at a time
    const way: Vec3 = [0, Math.cos(Math.PI / 3), -Math.sin(Math.PI / 3)]
    let last = rest
    let pace = 0
    for (let d = arm - 15; d < arm + BODY.shoulderReach; d += 0.1) {
      const target: Vec3 = [rest[0], rest[1] + way[1] * d, rest[2] + way[2] * d]
      const S = reachingShoulder(rest, target)
      expect(dist(S, target)).toBeLessThanOrEqual(arm + 1e-9)
      expect(rest[2] - S[2]).toBeLessThanOrEqual(0.55 * dist(S, rest))
      expect(Math.abs(dist(S, last) - pace)).toBeLessThan(0.02)
      pace = dist(S, last)
      last = S
    }
  })
})
