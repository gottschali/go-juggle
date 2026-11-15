import { describe, expect, it } from 'vitest'
import { analyze } from '../src'
import { synthClip, type SynthOptions } from './synth'

// What a detector does to a clip: jitter, balls hidden in the hand most of
// the time, and the odd miss in the air.
const rough = { occlusion: 0.7, dropout: 0.05, noisePx: 1.5 }

/** Tracks a synthetic clip and scores the result against what was simulated. */
function score(options: SynthOptions, usePose = false, poseEvery = 1) {
  const clip = synthClip(options)
  // The first guess of gravity is a third off, as one from the ball size would be.
  const result = analyze(clip.frames, {
    gravityPx: clip.gravityPx * 1.3,
    pose: usePose ? clip.pose.filter((_, k) => k % poseEvery === 0) : undefined,
  })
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
    expect(s.result.balls).toBe(3)
    expect(s.found).toBe(1)
    expect(s.valuesRight).toBe(1)
    expect(s.apexErrPx).toBeLessThan(0.5)
    expect(s.throwErrMs).toBeLessThan(8)
    expect(s.gravity).toBeCloseTo(1, 1)
    expect(s.result.beatSec).toBeCloseTo(0.2, 2)
  })

  it.each([[[3]], [[4]], [[5]]])('follows %j through occlusion and noise', (heights) => {
    const s = score({ heights, ...rough })
    expect(s.result.balls).toBe(s.clip.balls)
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
    // Without the hands a ball lost at a crossing may come back as a new one.
    expect(s.result.balls).toBeGreaterThanOrEqual(s.clip.balls)
    expect(s.found).toBeGreaterThan(0.95)
    expect(s.valuesRight).toBeGreaterThan(0.9)
  })

  it('tells the hands apart by side', () => {
    const { result } = score({ heights: [3] })
    const sides = result.throws.map((thr) => thr.side)
    // A cascade alternates hands.
    expect(sides.slice(1).every((side, k) => side !== sides[k])).toBe(true)
  })

  it.each([
    ['534', { heights: [5, 3, 4] }],
    ['7 balls', { heights: [7], tempo: 6 }],
    ['14 balls', { heights: [14], tempo: 9 }],
  ])('keeps the balls of %s apart with the hands known', (_name, options) => {
    const s = score({ ...options, ...rough }, true)
    expect(s.result.balls).toBe(s.clip.balls)
    expect(s.found).toBe(1)
    expect(s.valuesRight).toBe(1)
  })

  it.each([
    ['70706', { heights: [7, 0, 7, 0, 6] }],
    ['50505', { heights: [5, 0, 5, 0, 5] }],
  ])('counts the empty beats of %s with the hands known', (_name, options) => {
    const s = score({ ...options, ...rough }, true)
    expect(s.result.balls).toBe(s.clip.balls)
    expect(s.found).toBe(1)
    expect(s.valuesRight).toBe(1)
    // The beat is the pattern's, not the gap between throws.
    expect(s.result.beatSec).toBeCloseTo(0.2, 2)
  })

  it.each([
    ['534', { heights: [5, 3, 4] }],
    ['7 balls', { heights: [7], tempo: 6 }],
    ['70706', { heights: [7, 0, 7, 0, 6] }],
  ])('needs the hands of %s only fifteen times a second', (_name, options) => {
    const s = score({ ...options, ...rough }, true, 4)
    expect(s.result.balls).toBe(s.clip.balls)
    expect(s.found).toBe(1)
    expect(s.valuesRight).toBe(1)
  })

  it('ends a flight at the hand it comes down to, not below it', () => {
    const { clip, result } = score({ heights: [3], ...rough }, true)
    for (const flight of result.flights) {
      if (!flight.catchSeen) continue
      const truth = clip.throws.find((thr) => Math.abs(thr.tThrow - flight.tThrow) < 0.06)
      expect(flight.dropped).toBeUndefined()
      if (truth && flight.throwSeen) {
        expect(Math.abs(flight.tCatch - truth.tCatch)).toBeLessThan(0.08)
      }
    }
  })

  it('names the hand of every throw with the hands known', () => {
    const { result } = score({ heights: [3] }, true)
    const hands = result.throws.map((thr) => thr.hand)
    expect(hands.every((hand) => hand !== undefined)).toBe(true)
    expect(hands.slice(1).every((hand, k) => hand !== hands[k])).toBe(true)
  })
})
