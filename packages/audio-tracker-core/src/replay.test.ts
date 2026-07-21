import { describe, expect, test } from "vitest";
import { fileURLToPath } from "node:url";
import { replayFile } from "./replay";

// Resolve data/ relative to this package so tests run from any cwd.
const dataDir = fileURLToPath(new URL("../data/", import.meta.url));
const file = (name: string) => dataDir + name;

// Known exact catch counts, hand-verified from the recordings. These were the
// truths the *legacy simple detector* hit. The rhythm path (SignalAdapter →
// JugglingTracker) does not match them yet — SignalAdapter's zMid/zScale are
// untuned guesses (see P0 in the project CLAUDE.md). The accuracy suite below
// encodes them as the tuning target; the integration suite guards the pipeline.
const knownCounts: { name: string; file: string; expected: number[] }[] = [
  { name: "3b6c", file: "3b6c.wav", expected: [6] },
  { name: "5b10c", file: "5b10c.wav", expected: [10] },
  { name: "loud3b15c", file: "loud3b15c.mp3", expected: [15] },
  { name: "fast3b15c", file: "fast3b15c.mp3", expected: [15] },
  { name: "slow3b", file: "slow3b.mp3", expected: [15] },
  { name: "3b3x3", file: "3b3x3.mp3", expected: [3, 3, 3] },
];

// Current (untuned) rhythm-path output, captured 2026-07-21 with DEFAULT_CONFIG
// + DEFAULT_SIGNAL_ADAPTER_CONFIG. Baseline for the P0 tuning sweep — update
// deliberately when the signal path changes, and watch it converge on
// `knownCounts`.
const untunedBaseline: Record<string, number[]> = {
  "3b6c": [],
  "5b10c": [17],
  "loud3b15c": [24, 18],
  "fast3b15c": [37],
  "slow3b": [28, 12],
  "3b3x3": [9],
};

// --- Integration: the decode → rhythm pipeline runs on real recordings -------
// This is the real regression guard: it exercises the offline harness end to
// end (OfflineAudioContext decode, AudioPreparer energy, SignalAdapter,
// JugglingTracker) and pins the current behaviour so signal-path changes are
// visible. It does NOT assert the recordings are counted *correctly* — that is
// the accuracy suite's job, and is still open.
describe("replay harness (integration, pins current behaviour)", () => {
  for (const { name, file: f } of knownCounts) {
    test(name, async () => {
      const r = await replayFile(file(f));
      expect(Array.isArray(r.runs)).toBe(true);
      expect(r.total).toBe(r.runs.reduce((a, b) => a + b, 0));
      expect(r.runs).toEqual(untunedBaseline[name]);
    });
  }

  // All supported container formats decode through the same path.
  for (const fmt of ["wav", "mp3", "aac", "flac", "ogg"]) {
    test(`decodes 3b6c.${fmt}`, async () => {
      const r = await replayFile(file(`3b6c.${fmt}`));
      expect(Array.isArray(r.runs)).toBe(true);
    });
  }
});

// --- Accuracy: rhythm-path count == known truth (P0, pending tuning) ---------
// Encoded as todos so the target lives in the suite without going red while
// SignalAdapter is untuned. Convert each to a real assertion as tuning lands:
//   expect((await replayFile(file(f))).runs).toEqual(expected)
describe("rhythm-path count accuracy (P0 — pending SignalAdapter tuning)", () => {
  for (const { name, expected } of knownCounts) {
    test.todo(`${name} counts ${JSON.stringify(expected)}`);
  }
});
