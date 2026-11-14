import { expect, it } from 'vitest'
import { analyze } from '../src'
import { synthClip } from './synth'

// How long the analysis takes, as a guard against it getting slow again: a
// clip is analysed after every recording, in a browser, on whatever device
// the juggler has.
it('analyses a 14 second clip of 7 balls in a few seconds', () => {
  const clip = synthClip({
    heights: [7],
    tempo: 6,
    seconds: 14,
    occlusion: 0.7,
    dropout: 0.05,
    noisePx: 1.5,
  })
  const start = performance.now()
  const result = analyze(clip.frames, { gravityPx: clip.gravityPx * 1.3, pose: clip.pose })
  const ms = performance.now() - start
  console.log(`analyze: ${ms.toFixed(0)} ms for ${clip.frames.length} frames`)
  expect(result.balls).toBe(7)
  expect(ms).toBeLessThan(5000)
})
