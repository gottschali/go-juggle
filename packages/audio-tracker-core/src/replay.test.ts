import { describe, expect, test } from 'vitest'
import { fileURLToPath } from 'node:url'
import { replayFile } from './replay'

// Resolve data/ relative to this package so tests run from any cwd.
const dataDir = fileURLToPath(new URL('../data/', import.meta.url))

// The recordings in data/, each with where its runs are (seconds, read off
// the spectrogram: first throw to last catch) and how many catches each run
// has (counted by hand). The whole pipeline runs over each: decode, features,
// model, segmenter, tempo.
//
// These pin what the shipped model.json does, so expect to revisit them after
// retraining (tools/audio-model). The tolerances are what "usable" means: a
// run's ends within a second or so, its catches within a fifth.
const recordings: { file: string; runs: { start: number; end: number; catches: number }[] }[] = [
  { file: '3b6c.wav', runs: [{ start: 1.3, end: 3.7, catches: 6 }] },
  { file: '3b6c.mp3', runs: [{ start: 1.3, end: 3.7, catches: 6 }] },
  { file: '5b10c.wav', runs: [{ start: 1.0, end: 3.4, catches: 10 }] },
  {
    file: '3b3x3.mp3',
    runs: [
      { start: 1.6, end: 2.6, catches: 3 },
      { start: 5.1, end: 6.0, catches: 3 },
      { start: 7.9, end: 8.9, catches: 3 },
    ],
  },
  { file: 'loud3b15c.mp3', runs: [{ start: 1.5, end: 7.3, catches: 15 }] },
  { file: 'fast3b15c.mp3', runs: [{ start: 1.3, end: 6.05, catches: 15 }] },
  { file: 'slow3b.mp3', runs: [{ start: 1.4, end: 8.8, catches: 15 }] },
  { file: 'christian_3b100.mp3', runs: [{ start: 5.6, end: 40.0, catches: 100 }] },
  { file: 'christian_5b50.mp3', runs: [{ start: 4.6, end: 16.5, catches: 50 }] },
]

/** Seconds a run's start or end may be off. */
const EDGE_TOLERANCE = 1.3
/** A catch estimate may be off by a fifth, or by one catch on a short run. */
const closeEnough = (estimate: number, catches: number) =>
  Math.abs(estimate - catches) <= Math.max(1, 0.2 * catches)

describe('the detector on recordings with known runs', () => {
  for (const { file, runs: expected } of recordings) {
    test(file, async () => {
      const found = await replayFile(dataDir + file)
      for (const run of expected) {
        const match = found.find(
          (f) =>
            Math.abs(f.start - run.start) <= EDGE_TOLERANCE &&
            Math.abs(f.end - run.end) <= EDGE_TOLERANCE,
        )
        expect(match, `a run at ${run.start}-${run.end} s`).toBeDefined()
        expect(match!.catchesPerSecond).not.toBeNull()
        const estimate = Math.round(match!.durationSec * match!.catchesPerSecond!)
        expect(
          closeEnough(estimate, run.catches),
          `about ${run.catches} catches, got ${estimate}`,
        ).toBe(true)
      }
      // At most one run that is not there. christian_5b50 has one: the
      // knocks of the phone being put down before the juggling starts.
      expect(found.length).toBeLessThanOrEqual(expected.length + 1)
    })
  }

  test('silence has no runs in it', async () => {
    const { detectRuns } = await import('./replay')
    expect(detectRuns(new Float32Array(10 * 16000))).toEqual([])
  })
})
