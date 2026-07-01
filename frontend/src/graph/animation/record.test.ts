import { describe, expect, it } from 'vitest'
import { computeFrameCount, frameTime } from './record'

describe('computeFrameCount', () => {
  it('computes frames for a whole-second duration', () => {
    expect(computeFrameCount(1, 30)).toBe(30)
  })

  it('rounds up fractional frames', () => {
    expect(computeFrameCount(0.6, 30)).toBe(18)
    expect(computeFrameCount(0.61, 30)).toBe(19)
  })

  it('always returns at least 1 frame', () => {
    expect(computeFrameCount(0, 30)).toBe(1)
  })
})

describe('frameTime', () => {
  it('maps frame index to seconds at the given fps', () => {
    expect(frameTime(0, 30)).toBe(0)
    expect(frameTime(15, 30)).toBe(0.5)
    expect(frameTime(30, 30)).toBe(1)
  })
})
