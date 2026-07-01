import { describe, expect, it } from 'vitest'
import { computeFrameState } from './CanvasAnimator'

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
