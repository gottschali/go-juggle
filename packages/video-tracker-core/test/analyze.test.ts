import { describe, expect, it } from 'vitest'
import { analyze } from '../src'
import { synthClip, type SynthOptions } from './synth'

// What a detector does to a clip: jitter, balls hidden in the hand most of
// the time, and the odd miss in the air.
const rough = { occlusion: 0.7, dropout: 0.05, noisePx: 1.5 }

/** Tracks a synthetic clip and scores the result against what was simulated. */
function score(options: SynthOptions) {
  const clip = synthClip(options)
  // The first guess of gravity is a third off, as one from the ball size would be.
  const result = analyze(clip.frames, { gravityPx: clip.gravityPx * 1.3 })
  let matched = 0
  let throwErr = 0
  let apexErr = 0
  let valued = 0
  let valueOk = 0
  for (const truth of clip.throws) {
    const k = result.flights.findIndex((f) => Math.abs(f.tThrow - truth.tThrow) < 0.06)
    if (k < 0) continue
    matched++
    throwErr += Math.abs(result.flights[k].tThrow - truth.tThrow)
    apexErr += Math.abs(result.flights[k].apex.y - truth.apexY)
    const value = result.throws.find((thr) => thr.flight === k)?.value
    if (value !== undefined && !Number.isNaN(truth.height)) {
      valued++
      if (value === truth.height) valueOk++
    }
  }
  return {
    clip,
    result,
    found: matched / clip.throws.length,
    throwErrMs: (throwErr / matched) * 1000,
    apexErrPx: apexErr / matched,
    valuesRight: valueOk / valued,
    gravity: result.gravityPx / clip.gravityPx,
  }
}

describe('analyze', () => {
  it('measures a clean cascade to a fraction of a pixel and of a frame', () => {
    const s = score({ heights: [3] })
    expect(s.result.tracks).toHaveLength(3)
    expect(s.found).toBe(1)
    expect(s.valuesRight).toBe(1)
    expect(s.apexErrPx).toBeLessThan(0.5)
    expect(s.throwErrMs).toBeLessThan(8)
    expect(s.gravity).toBeCloseTo(1, 1)
    expect(s.result.beatSec).toBeCloseTo(0.2, 2)
  })

  it.each([[[3]], [[4]], [[5]]])('follows %j through occlusion and noise', (heights) => {
    const s = score({ heights, ...rough })
    expect(s.result.tracks).toHaveLength(s.clip.balls)
    expect(s.found).toBe(1)
    expect(s.valuesRight).toBe(1)
    expect(s.apexErrPx).toBeLessThan(1)
    expect(s.throwErrMs).toBeLessThan(30)
  })

  it.each([
    ['534', { heights: [5, 3, 4] }],
    ['7 balls', { heights: [7], tempo: 6 }],
    ['9 balls at 30 fps', { heights: [9], tempo: 7, fps: 30 }],
  ])('finds every throw of %s and nearly every value', (_name, options) => {
    const s = score({ ...options, ...rough })
    expect(s.result.tracks).toHaveLength(s.clip.balls)
    expect(s.found).toBe(1)
    expect(s.valuesRight).toBeGreaterThan(0.9)
  })

  it('tells the hands apart by side', () => {
    const { result } = score({ heights: [3] })
    const sides = result.throws.map((thr) => thr.side)
    // A cascade alternates hands.
    expect(sides.slice(1).every((side, k) => side !== sides[k])).toBe(true)
  })

  // Balls that share a hand or cross closely still swap identities: the
  // values of a 14 ball flash come out about 60% right.
  it.todo('keeps 14 balls apart')
})
