import { describe, expect, it } from 'vitest'
import { HANDLE_ANGLE, wristToHandle } from './skeleton'
import type { Vec3 } from './types'
import { dot, normalize, QUAT_IDENTITY, qRotate } from './vec'

// A handle in a closed hand's own frame, from the fingers' line toward the thumb.
const inHand: Vec3 = [0, Math.cos(HANDLE_ANGLE), Math.sin(HANDLE_ANGLE)]
const off = (s: 0 | 1, dir: Vec3) =>
  Math.acos(Math.min(1, dot(qRotate(wristToHandle(s, QUAT_IDENTITY, dir), inHand), normalize(dir))))

describe('wristToHandle', () => {
  it('lays a handle diagonally across the palm, tilted either way', () => {
    for (const s of [0, 1] as const)
      for (const dir of [
        [0, 1, 0.4],
        [0.5, 1, 0.4],
        [-0.5, 1, 0.4],
      ] as Vec3[])
        expect(off(s, dir)).toBeLessThan(1e-6)
  })

  it('bends no further than a wrist does', () => {
    for (const dir of [
      [1, 0.1, 0],
      [0, -1, 0],
      [0, 0, -1],
    ] as Vec3[]) {
      const [, , , w] = wristToHandle(0, QUAT_IDENTITY, dir)
      expect(2 * Math.acos(Math.abs(w))).toBeLessThan(1.2)
    }
  })

  it('leaves the wrist straight at no weight', () => {
    expect(wristToHandle(0, QUAT_IDENTITY, [0.5, 1, 0.4], 0)[3]).toBeCloseTo(1)
  })
})
