# CLAUDE.md: @gojuggle/audio-tracker-*

Guide for working on the **Audio Counter**: it times juggling runs from the
microphone, in the browser, offline.

## What it does, and what it does not

It answers one question well: **when does a run start and when does it
stop**. A small model listens for whether juggling is going on; a run's
duration falls out of that. The catch count is *derived*: the run's duration
times its tempo. It does not try to hear every catch (the first version of
this package did, and a quiet catch or a noise would break the count or end
the run).

## Pipeline

```
microphone ─ MicrophoneCapture (AudioWorklet, voice processing off) ─ Resampler ─┐
uploaded file ─ decodeAudioData at 16 kHz ───────────────────────────────────────┤
                                                                                 ▼
                                                              RunDetector (16 kHz mono PCM)
   FeatureExtractor: 32 log-mel bands every 16 ms, slow running mean removed
        ├─ JugglingModel: P(juggling) 8 times a second, from the 2 s around each moment
        │     └─ RunSegmenter: runs with a start and an end
        └─ onset strength ─ TempoEstimator: catches per second of the run
```

### `@gojuggle/audio-tracker-core/src/`

- **`RunDetector.ts`**: the pipeline as one object. `push(pcm)` returns
  `runStarted` / `runEnded` / `runDiscarded` events. Time is counted in
  samples pushed, so a recording replays to the runs it produced live.
- **`features.ts`**: the front end. Training runs this same file
  (`scripts/extract-features.ts`), so the model never sees features computed
  two ways. Changing anything here means retraining.
- **`detector.ts`** + **`model.json`**: the model, a 1-D conv net of about 14k
  8-bit weights, run with plain arrays. `model.json` is written by
  `tools/audio-model/train.py export`; never edit it by hand.
- **`segmenter.ts`**: hysteresis over the model's answers. Quick to start, slow
  to stop: a quiet catch must not cut a run in two. `segments` in
  `tools/audio-model/train.py` is the same rule and is where it is validated;
  change both together.
- **`tempo.ts`**: the run's tempo from the autocorrelation of onset strength,
  with running sums (constant memory for any run length).
- **`noise.ts`**: the room's noise floor, the quietest frame of the last few
  seconds. At `NOISY_DB` or above the app warns that runs may be missed; the
  line was measured by mixing hiss into the recordings in `data/`.
- **`MicrophoneCapture.ts`** + **`pcm-worklet.js`**: microphone to 16 kHz
  chunks. The worklet is plain JS loaded by URL from the app's own origin (the
  CSP allows no blob scripts). Echo cancellation, noise suppression and
  automatic gain are turned off: they are built for speech and erase catches.
- **`resample.ts`**: windowed-sinc resampler from the device rate.
- **`replay.ts`**: decode a file in node and run the detector over it. Node
  only (`node-web-audio-api`), so not exported from `index.ts`.
- **`data/`**: recordings with known catch counts; `replay.test.ts` checks the
  runs and estimates the detector gives for them.

### `@gojuggle/audio-tracker-react/src/`

- **`useAudioCounter.ts`**: owns the microphone's lifecycle, exposes the run
  in progress and the completed runs as React state. `mergedRun` joins two
  runs of one recording that the detector cut apart.
- **`analyzeFile.ts`**: the same detector over an uploaded audio or video file.

### In `apps/web`

`AudioCounterPanel` (owns the hooks) renders `AudioCounterView` (draws state,
has the stories). A run is logged to practice as a **duration**; the trick's
rate (`internal/service/rate.go`, #203) turns it into catches wherever those
are wanted. On screen, a run's catches come from its own tempo, else the
picked trick's rate, else the pattern's rate from the local WASM siteswap
engine, so the estimate works offline.

## Principles

- **Core stays free of React and of the DOM beyond Web Audio.** Only `-react`
  imports React.
- **Everything runs on the device.** Audio never leaves it; the model ships in
  the app's precached chunk.
- **One front end.** Features are computed by `features.ts` for training and
  inference alike.
- **Slow to stop.** Ending a run mid-juggle is the worst failure; a run that
  ends a second late is fine.

## Commands

```bash
pnpm --filter @gojuggle/audio-tracker-core run test
pnpm --filter @gojuggle/audio-tracker-core run typecheck
```

Training, evaluation and labelling: `tools/audio-model/README.md`.
