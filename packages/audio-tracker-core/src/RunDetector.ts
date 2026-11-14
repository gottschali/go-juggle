// The whole detector in one object: 16 kHz PCM in, juggling runs out.
//
//   PCM -> FeatureExtractor -> JugglingModel -> RunSegmenter -> runs
//                    \-> onset strength -> TempoEstimator -> catches per second
//
// Nothing here touches the microphone, the DOM or a clock: time is counted in
// samples pushed, so a recording replays to exactly the runs it produced live.

import { JugglingModel } from './detector.ts'
import {
  FeatureExtractor,
  FRAME_SEC,
  HOP_SIZE,
  N_MELS,
  SAMPLE_RATE,
  WINDOW_SIZE,
} from './features.ts'
import { NoiseMeter } from './noise.ts'
import { RunSegmenter, type SegmenterConfig } from './segmenter.ts'
import { TempoEstimator } from './tempo.ts'

/** One run of juggling, in seconds from the start of the audio. */
export interface DetectedRun {
  start: number
  end: number
  durationSec: number
  /**
   * The run's rhythm in catches per second, or null when none stood out
   * (very short runs, catches too quiet to hear). `durationSec` times this
   * estimates the catch count.
   */
  catchesPerSecond: number | null
}

export type RunDetectorEvent =
  /** A run has begun; `start` lies a second or two back, when the model became sure. */
  | { type: 'runStarted'; start: number }
  | { type: 'runEnded'; run: DetectedRun }
  /** What looked like a run was too short to be one. */
  | { type: 'runDiscarded' }

export interface RunDetectorOptions {
  model?: JugglingModel
  segmenter?: Partial<SegmenterConfig>
}

/** The time at the middle of frame `index`'s window, seconds. */
const frameTime = (index: number) => (index * HOP_SIZE + WINDOW_SIZE / 2) / SAMPLE_RATE

/** Onset strengths kept from before a run is recognised, so its tempo is
 *  measured from its first catch: a little more than the model looks back. */
const ONSET_HISTORY_SEC = 4

export class RunDetector {
  private readonly model: JugglingModel
  private readonly segmenter: RunSegmenter
  private readonly extractor: FeatureExtractor
  /** The last `receptiveField` frames, oldest first. */
  private readonly window: Float32Array
  private frames = 0
  private samples = 0
  private readonly onsetHistory = new Float32Array(Math.ceil(ONSET_HISTORY_SEC / FRAME_SEC))
  private readonly noise = new NoiseMeter()
  private tempo: TempoEstimator | null = null
  private lastProbability = 0
  private events: RunDetectorEvent[] = []

  constructor(opts: RunDetectorOptions = {}) {
    this.model = opts.model ?? new JugglingModel()
    this.segmenter = new RunSegmenter(this.model.stride * FRAME_SEC, opts.segmenter)
    this.window = new Float32Array(this.model.receptiveField * N_MELS)
    this.extractor = new FeatureExtractor((frame, onset) => this.onFrame(frame, onset))
  }

  /** Seconds of audio pushed so far. */
  get time(): number {
    return this.samples / SAMPLE_RATE
  }

  /** When the run in progress began (seconds into the audio), or null between runs. */
  get runStart(): number | null {
    return this.segmenter.runStart
  }

  /** The model's latest P(juggling), for a "hearing something" indicator. */
  get probability(): number {
    return this.lastProbability
  }

  /** The room's noise floor, dB re full scale; null in the first half second. See NOISY_DB. */
  get noiseDb(): number | null {
    return this.noise.floorDb
  }

  /** The rhythm of the run in progress so far, catches per second. */
  get catchesPerSecond(): number | null {
    return this.tempo?.catchesPerSecond() ?? null
  }

  /** Feed 16 kHz mono samples; returns what they made happen. */
  push(pcm: Float32Array): RunDetectorEvent[] {
    this.samples += pcm.length
    this.extractor.push(pcm)
    return this.takeEvents()
  }

  /** The audio is over: close the run in progress, if any. */
  flush(): RunDetectorEvent[] {
    this.handle(this.segmenter.flush())
    return this.takeEvents()
  }

  private takeEvents(): RunDetectorEvent[] {
    const events = this.events
    this.events = []
    return events
  }

  private onFrame(frame: Float32Array, onset: number): void {
    const { receptiveField, stride } = this.model
    // Slide the window one frame and append.
    this.window.copyWithin(0, N_MELS)
    this.window.set(frame, (receptiveField - 1) * N_MELS)
    this.onsetHistory[this.frames % this.onsetHistory.length] = onset
    this.tempo?.push(onset)
    this.noise.push(this.extractor.levelDb)
    this.frames += 1

    if (this.frames >= receptiveField && (this.frames - receptiveField) % stride === 0) {
      this.lastProbability = this.model.predict(this.window)[0]
      const middle = this.frames - receptiveField + (receptiveField - 1) / 2
      this.handle(this.segmenter.update(this.lastProbability, frameTime(middle)))
    }
  }

  private handle(events: ReturnType<RunSegmenter['update']>): void {
    for (const e of events) {
      if (e.type === 'runStarted') {
        this.tempo = this.tempoSince(e.start)
        this.events.push(e)
      } else {
        const rate = this.tempo?.catchesPerSecond() ?? null
        this.tempo = null
        if (e.type === 'runDiscarded') this.events.push({ type: 'runDiscarded' })
        else
          this.events.push({
            type: 'runEnded',
            run: {
              start: e.start,
              end: e.end,
              durationSec: e.end - e.start,
              catchesPerSecond: rate,
            },
          })
      }
    }
  }

  /** A tempo estimator that has already heard the run's onsets since `start`. */
  private tempoSince(start: number): TempoEstimator {
    const tempo = new TempoEstimator()
    const size = this.onsetHistory.length
    const first = Math.max(
      0,
      this.frames - size,
      Math.round((start * SAMPLE_RATE - WINDOW_SIZE / 2) / HOP_SIZE),
    )
    for (let i = first; i < this.frames; i++) tempo.push(this.onsetHistory[i % size])
    return tempo
  }
}
