import { describe, expect, it } from 'vitest'
import { computeFitTransform, computeFrameState } from './CanvasAnimator'

describe('computeFrameState', () => {
  it('reports step 0 at t=0', () => {
    expect(computeFrameState(0, 0.2, 3)).toEqual({ currentStep: 0, progress: 0 })
  })

  it('advances to the next step once secondsPerThrow elapses', () => {
    expect(computeFrameState(0.2, 0.2, 3)).toEqual({ currentStep: 1, progress: 0 })
  })

  it('reports a fractional progress mid-throw', () => {
    const r = computeFrameState(0.3, 0.2, 3)
    expect(r.currentStep).toBe(1)
    expect(r.progress).toBeCloseTo(0.5, 5)
  })

  it('clamps to the last step at the very end of the sequence', () => {
    const r = computeFrameState(0.6, 0.2, 3)
    expect(r.currentStep).toBe(2)
    expect(r.progress).toBeCloseTo(1, 5)
  })

  it('handles zero steps without dividing by zero', () => {
    expect(computeFrameState(0, 0.2, 0)).toEqual({ currentStep: 0, progress: 0 })
  })
})

describe('computeFitTransform', () => {
  it('does not shrink a graph that already fits (scale capped at 1)', () => {
    const positions = { a: { x: 300, y: 220 }, b: { x: 340, y: 260 } }
    const r = computeFitTransform(positions, ['a', 'b'], 640, 480)
    expect(r.scale).toBe(1)
  })

  it('shrinks a graph whose bounding box exceeds the canvas', () => {
    // bbox is 2000x2000 -- way bigger than a 640x480 canvas
    const positions = { a: { x: 0, y: 0 }, b: { x: 2000, y: 2000 } }
    const r = computeFitTransform(positions, ['a', 'b'], 640, 480)
    expect(r.scale).toBeLessThan(1)
    expect(r.scale).toBeGreaterThan(0)
  })

  it('keeps every node within the canvas bounds after transform (no clipping)', () => {
    const positions = {
      a: { x: -500, y: -500 },
      b: { x: 1500, y: -500 },
      c: { x: 1500, y: 1500 },
      d: { x: -500, y: 1500 },
    }
    const ids = ['a', 'b', 'c', 'd']
    const { scale, offsetX, offsetY } = computeFitTransform(positions, ids, 640, 480)
    for (const id of ids) {
      const p = positions[id as keyof typeof positions]
      const screenX = p.x * scale + offsetX
      const screenY = p.y * scale + offsetY
      expect(screenX).toBeGreaterThanOrEqual(0)
      expect(screenX).toBeLessThanOrEqual(640)
      expect(screenY).toBeGreaterThanOrEqual(0)
      expect(screenY).toBeLessThanOrEqual(480)
    }
  })

  it('centers the bounding box in the canvas', () => {
    const positions = { a: { x: 100, y: 100 }, b: { x: 300, y: 300 } }
    const { scale, offsetX, offsetY } = computeFitTransform(positions, ['a', 'b'], 640, 480)
    const screenCenterX = 200 * scale + offsetX
    const screenCenterY = 200 * scale + offsetY
    expect(screenCenterX).toBeCloseTo(320, 5)
    expect(screenCenterY).toBeCloseTo(240, 5)
  })

  it('returns an identity-ish transform for no positioned nodes', () => {
    expect(computeFitTransform({}, ['a'], 640, 480)).toEqual({ scale: 1, offsetX: 0, offsetY: 0 })
  })
})
