# CLAUDE.md — @gojuggle/audio-tracker-*

Guide for continuing work on the **juggling audio counter**. Read this first
when picking up the packages. It captures the architecture, the current state,
and the prioritized next steps.

> Ported from the standalone `juggling-counter` Svelte lab into the go-juggle
> pnpm workspace as `@gojuggle/audio-tracker-core` (+ `-react`). The original
> lab remains the audio-tuning ground where the recordings live; the tracker's
> source of truth is now here.

## Project goal

Count juggling catches in real time from audio, reliably enough to be
"approximately right", running in-browser on a mid-range consumer phone,
offline-capable. The headline requirement: **a run must not stop mid-juggle**
because of a quiet catch or background noise.

## Packages & stack

Pure-core / renderer split (load-bearing, see `packages/README.md`):

- **`@gojuggle/audio-tracker-core`** — pure, framework-agnostic. The tracker
  state machine, the interim energy→probability signal source, the Web Audio
  front-end, a UI-agnostic bridge, the synth generator, and the offline replay
  harness + tests. May touch Web Audio (DOM) — the same documented exception
  `siteswap-core` uses for WASM/Worker — but never React/Svelte/three.
- **`@gojuggle/audio-tracker-react`** — the only package here allowed to import
  React. Owns the `useAudioCounter` hook (mic lifecycle + rAF loop + state).
- Consumed by **`apps/web`** at the `Audio Counter` mini-app
  (`apps/web/src/components/AudioCounterPanel.tsx`, route `/apps/audio`).

Packages are consumed as **TypeScript source** (`main`/`types` → `./src/index.ts`,
no build step), like every other workspace package. Tests: vitest.

The tracker core is written to port cleanly to Go (server-side re-analysis, P4).

## Architecture (current)

```
mic → AudioProcessor → AudioPreparer → scalar energy value per batch (~512 samples)
                                          │
                                SignalAdapter (energy → pseudo-prob)
                                          │
                                JugglingTracker (pure state machine)
                                          │
              ┌───────────────────────────┴───────────────────────────┐
   live (browser)                                    offline (tests / tuning)
   TrackerBridge → useAudioCounter → React UI        replay.ts → run counts
```

### `@gojuggle/audio-tracker-core/src/`

- **`tracker.ts`** — `JugglingTracker`, a **pure deterministic state machine**
  (idle → provisional → active). Consumes `Frame {t, pCatch, pDrop?}`, emits
  semantic events (`runStarted`, `catch`, `catchBackfilled`, `drop`,
  `runEnded`, `runDiscarded`). No audio/timers/UI. O(1) memory per run.
- **`types.ts`** — `TrackerConfig` (full parameter surface, documented) +
  `DEFAULT_CONFIG`, event union, `DebugInfo`. Source of truth for the planned
  expert-mode UI.
- **`SignalAdapter.ts`** — converts the scalar energy signal into a
  pseudo-probability (asymmetric noise-floor EMA + logistic). Interim signal
  source; the ML model replaces *this*, not the tracker. Exposes `noiseFloor`.
- **`AudioProcessor.ts` / `AudioPreparer.ts`** — Web Audio front-end: mic
  capture and per-batch energy (averaged FFT byte magnitudes). `AudioPreparer`
  takes any `AudioNode` (browser live node, or the node-web-audio-api node in
  the offline harness).
- **`TrackerBridge.ts`** — maps tracker events onto a `setCount`/`addSequence`
  callback interface with `Sequence` objects. UI-agnostic (no React/Svelte).
- **`sequence.ts`** — `Sequence` run/event model used by the bridge.
- **`synth.ts`** — deterministic synthetic probability-stream generator. Stand-
  in for the ML model and a fuzzing harness for parameter sweeps.
- **`replay.ts`** — offline replay harness. Decodes a `data/*.wav|mp3` with an
  `OfflineAudioContext` (no audio device needed) and runs it through
  AudioPreparer's energy (`batchEnergy`) `→ SignalAdapter → JugglingTracker`,
  returning per-run counts. The analyser itself runs in JS (`analyser.ts`,
  the spec's AnalyserNode math, bit-identical to node-web-audio-api's): sampling
  a real AnalyserNode by suspending an offline render raced the backend's render
  thread and made the counts flaky (#154).
  Depends on the node-only `node-web-audio-api`, so it is **not** re-exported
  from `index.ts` (browser bundles must not pull it in) — imported directly by
  its test.
- **`analyser.ts`** — JS implementation of the AnalyserNode math used by the
  offline harness (see `replay.ts`). Tested by `analyser.test.ts`.
- **`tracker.test.ts`** — vitest cases on synthetic streams. Keep green.
- **`replay.test.ts`** — integration (decode → rhythm pipeline runs on real
  recordings, current behaviour pinned) + the P0 count-accuracy targets as
  `test.todo`.
- **`data/`** — the known-count recordings (`3b6c` in several codecs for decode coverage, plus longer takes).

### `@gojuggle/audio-tracker-react/src/`

- **`useAudioCounter.ts`** — React hook. Port of the old `Controller` +
  `Recorder.svelte`: creates `AudioProcessor`/`AudioPreparer`/`TrackerBridge`,
  drives the rAF loop, exposes `{ count, isRecording, sequences, error, start,
  stop, toggle, reset }`. Always the rhythm path (the legacy simple detector
  did not come across).

### Key design principles (do not regress)

- **Tracker stays signal-source-agnostic and pure.** Audio/model/UI never leak
  into it. This is what makes it testable, replayable, and Go-portable.
- **The ML model stays dumb; juggling knowledge lives in the tracker.** Bias
  the model toward recall; the tracker's timing gate kills false positives.
- **False positives are cheap, misses are expensive.** A missed catch can end a
  run (the cardinal sin); a stray detection gets gated out by the period model.
- **Backfill must never inflate counts at run end.** Uncommitted backfills die
  with the run. There is a test for this; keep it.
- **Time-like parameters are period-relative** (units of T) where possible, so
  slow club juggling and fast bag flashing share one parameter set.
- **Keep core free of React/Svelte/three.** Only `-react` imports React.

## Commands

From the workspace root or a package dir:

```bash
pnpm install
# core tests (accuracy cases are test.todo until P0 tuning lands)
pnpm --filter @gojuggle/audio-tracker-core run test
pnpm --filter @gojuggle/audio-tracker-core run typecheck
# frontend (includes the Audio Counter integration)
pnpm --filter @gojuggle/web run dev
pnpm --filter @gojuggle/web run typecheck
```

---

## TODO — prioritized

### P0 — Validate & tune the rhythm tracker on real audio

The replay harness now exists (`replay.ts`) and runs the real recordings
through the rhythm path. But the `SignalAdapter` defaults (`zMid: 3`,
`zScale: 1.5`) are untuned guesses, so counts are **well off** the known truths
(which were validated on the *old simple* detector). Current untuned baseline
(captured 2026-07-21, pinned in `replay.test.ts`):

| file | known truth | untuned rhythm-path |
|------|-------------|---------------------|
| `3b6c.wav`      | `[6]`       | `[]`      |
| `5b10c.wav`     | `[10]`      | `[17]`    |
| `loud3b15c.mp3` | `[15]`      | `[24,18]` |
| `fast3b15c.mp3` | `[15]`      | `[37]`    |
| `slow3b.mp3`    | `[15]`      | `[28,12]` |
| `3b3x3.mp3`     | `[3,3,3]`   | `[9]`     |

- [ ] Tune `SignalAdapter` + `TrackerConfig` against these. `replayFile` accepts
      `signalConfig` / `trackerConfig` overrides — it *is* the parameter-sweep
      loop (try N configs, report count error).
- [ ] As each case matches, convert its `test.todo` in the accuracy `describe`
      into a real assertion: `expect((await replayFile(file(f))).runs).toEqual(expected)`.
- [ ] Sanity-check the `3b3x3` multi-run case end-to-end (3 separate runs).
- [x] Offline replay harness mirroring the live decode path — `replay.ts`.
- [x] Known-count recordings ported to `data/` and wired into vitest.

### P1 — Expert-mode UI (in `-react` / `apps/web`)

- [ ] Parameter panel driven by `TrackerConfig` (group by concern as in
      `types.ts`: thresholds / lifecycle / period / backfill / drops).
- [ ] Debug view consuming the `DebugInfo` stream (live plot of pCatch,
      effective threshold, predicted window, T, σ, count). Stream-only, not
      stored — `TrackerBridge` already accepts an `onDebug`; thread it through
      `useAudioCounter` (add an option) into the panel.
- [ ] Backfill indicator: visually flag `catchBackfilled` events distinctly
      from `catch` in the counter UI.

### P2 — Calibration flow

A 10–15 s ritual ("juggle ~10 catches quietly"). Produces:

- [ ] **Spectral prop template**: mean mel spectrum over detected catch frames.
      At runtime, gate/scale probability by cosine similarity to the template
      (cheap matched filter; adapts to silicone balls vs beanbags vs clubs
      without retraining). Needs spectral data, so likely lands with the ML
      feature pipeline (P3).
- [ ] **Noise-floor capture** + runtime monitoring: if the running noise floor
      (from `SignalAdapter.noiseFloor` or the model's background class) exceeds
      the calibrated floor by a margin for a sustained duration, surface a
      "conditions changed — recalibrate?" prompt. Keep running with the old
      profile until the user accepts. New params: margin (dB), persistence (s).
- [ ] **Initial period seed**: feed the calibration tempo as a warm prior so
      the first real run locks on faster.

### P3 — ML onset model (the main reliability upgrade)

Replaces `SignalAdapter` with a real frame-level classifier. Tracker unchanged.

- [ ] **Data**: record ~1 hr clean catches (a few props, distances, tempos;
      floor + table mic placement). ~10 min drops on different surfaces.
      Deliberate negatives (speech, claps, walking, phone set-down). A few
      "known exact count" runs as an end-to-end test set.
- [ ] **Labels**: bootstrap onsets with the current detector on clean audio,
      hand-correct (Audacity label tracks). Soften each onset to a small
      Gaussian target (±2–3 frames).
- [ ] **Features**: 16 kHz mono, log-mel or **PCEN** (~32–40 bands, 25 ms win,
      10 ms hop), ±~7 frame context. Consider baking feature extraction into
      the ONNX graph so JS feeds raw PCM.
- [ ] **Model**: tiny CNN (Schlüter/Böck style), 3-class head
      **catch / drop / background**, ~20–80k params, int8 → <100 KB. This is
      where `pDrop` becomes real (and `stopOnDrop` / drop-ends-run gets used).
- [ ] **Augmentation** (scoped to "quiet room, some speech/music"): mix speech
      + quiet music at SNR +5..+20 dB, light reverb, gain jitter, AAC codec sim.
      Skip extreme 0 dB street noise (explicitly out of scope).
- [ ] **Deploy**: PyTorch → ONNX → `onnxruntime-web` (WASM + SIMD; do NOT rely
      on WebGPU — iOS Safari flaky). Capture PCM via `AudioWorklet`. Wire output
      into the tracker via a new model-backed signal source (parallel to
      `SignalAdapter`, same `{t, pCatch, pDrop}` contract).
- [ ] **Eval**: onset F1 @ ±50 ms tolerance **and** end-to-end count error /
      run-survival on the known-count set. Split by session + device, never by
      random frames. Pick the operating point from run-survival, not raw F1.

### P4 — Recording sharing + retraining (Go backend — already in go-juggle)

- [ ] Opt-in "share this recording to improve detection" after a run.
- [ ] Go backend: store shared recordings + (optional) user-confirmed counts as
      weak labels. Retraining pipeline.
- [ ] Server-side re-analysis: port/run the tracker in Go over uploaded audio.

### P5 — Non-uniform rhythms (siteswaps)

Current period model assumes evenly spaced catches (true for cascade/fountain,
false for e.g. 531 or anything with a 0/2). The state machine was designed so
this slots in later. Note: go-juggle already owns a real siteswap engine
(`@gojuggle/siteswap-core`, Go/WASM) — the declared-siteswap path can derive
the expected catch rhythm from it.

- [ ] **Cyclic interval pattern**: after a few cycles, learn the repeating
      sequence of inter-catch gaps instead of a single T; predict windows from
      the phase within the cycle.
- [ ] **Declared siteswap** (expert feature): user enters the pattern; derive
      the expected catch rhythm from it (via `siteswap-core`).
- [ ] **Temporal tempo updates within a run** (currently "one run ≈ one tempo"
      is assumed acceptable; revisit only if needed).

## Open decisions parked for later

- Backfill UX when count jumps late (by design): how prominently to signal it.
- Whether the displayed count may revise downward (e.g. trailing events
  reclassified as drops at run end) or stays append-only. Currently effectively
  append-only; revisit with the drop model (P3).
- First-throw convention default (`count` vs `ignoreFirst`) — decide empirically
  once P0 tuning tells us which matches the known-count truths.
