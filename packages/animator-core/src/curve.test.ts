import { describe, expect, it } from 'vitest'
import { leastAccelTangents } from './curve'
import type { Vec3 } from './types'

// A cubic Hermite span's acceleration at its start and end, from its ends' points and tangents.
const accel = (p0: Vec3, p1: Vec3, v0: Vec3, v1: Vec3, h: number) => ({
  start: p0.map((_, k) => (6 * (p1[k] - p0[k]) - (4 * v0[k] + 2 * v1[k]) * h) / (h * h)),
  end: p0.map((_, k) => (-6 * (p1[k] - p0[k]) + (2 * v0[k] + 4 * v1[k]) * h) / (h * h)),
})

describe('leastAccelTangents', () => {
  it('keeps the acceleration continuous at every point between', () => {
    const pts: Vec3[] = [
      [7, 0, 100],
      [10, -47, 115],
      [23, -32, 100],
      [22, -23, 106],
      [33, 0, 100],
    ]
    const knots = [0, 0.3, 0.45, 0.6, 1]
    const v = leastAccelTangents(pts, knots, [-80, 120, 300], [40, 10, -200])
    for (let i = 1; i < pts.length - 1; i++) {
      const before = accel(pts[i - 1], pts[i], v[i - 1], v[i], knots[i] - knots[i - 1]).end
      const after = accel(pts[i], pts[i + 1], v[i], v[i + 1], knots[i + 1] - knots[i]).start
      before.forEach((a, k) => expect(after[k]).toBeCloseTo(a, 6))
    }
  })

  it('moves at a steady speed along evenly spaced points on a line', () => {
    const pts: Vec3[] = [0, 1, 2, 3].map((k): Vec3 => [10 * k, 0, 100])
    const v = leastAccelTangents(pts, [0, 1, 2, 3], [10, 0, 0], [10, 0, 0])
    for (const t of v) expect(t).toEqual([10, 0, 0])
  })

  it('keeps the given ends', () => {
    const v = leastAccelTangents(
      [
        [0, 0, 0],
        [5, 0, 0],
        [9, 3, 0],
      ],
      [0, 1, 2],
      [1, 2, 3],
      [4, 5, 6],
    )
    expect(v[0]).toEqual([1, 2, 3])
    expect(v[2]).toEqual([4, 5, 6])
  })
})
