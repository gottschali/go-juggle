// Turns the model's stream of P(juggling) into runs with a start and an end.
//
// A run starts once the model has said "juggling" a few times in a row (half
// a second) and ends once it has said "not juggling" for twice as long: slow to stop, so
// a quiet catch or a noise over the pattern does not cut a run in two, while
// the pause after a drop (seconds) still does. Both edges are dated back to
// the first answer of the streak that decided them.
//
// The same rule, with the same defaults, is `segments` in
// tools/audio-model/train.py, which is where it is validated.

export interface SegmenterConfig {
  /** P(juggling) at or above this counts as juggling. */
  threshold: number
  /** Answers in a row above the threshold that start a run. */
  onOutputs: number
  /** Answers in a row below the threshold that end a run. */
  offOutputs: number
  /** Runs shorter than this are dropped, seconds. */
  minRunSec: number
}

export const DEFAULT_SEGMENTER_CONFIG: SegmenterConfig = {
  threshold: 0.5,
  onOutputs: 4,
  offOutputs: 8,
  minRunSec: 1.0,
}

export type SegmentEvent =
  /** A run has begun, `start` seconds into the audio (already in the past). */
  | { type: 'runStarted'; start: number }
  | { type: 'runEnded'; start: number; end: number }
  /** What looked like a run was too short to be one. */
  | { type: 'runDiscarded'; start: number; end: number }

export class RunSegmenter {
  private readonly cfg: SegmenterConfig
  /** Seconds between two answers. */
  private readonly step: number
  private active = false
  private above = 0
  private below = 0
  private start = 0
  private lastTime = 0

  constructor(stepSec: number, cfg: Partial<SegmenterConfig> = {}) {
    this.cfg = { ...DEFAULT_SEGMENTER_CONFIG, ...cfg }
    this.step = stepSec
  }

  /** When the run in progress began, or null between runs. */
  get runStart(): number | null {
    return this.active ? this.start : null
  }

  /** Feed one answer, for the moment `time` seconds into the audio. */
  update(p: number, time: number): SegmentEvent[] {
    const { threshold, onOutputs, offOutputs } = this.cfg
    const events: SegmentEvent[] = []
    this.lastTime = time
    if (p >= threshold) {
      this.above += 1
      this.below = 0
      if (!this.active && this.above >= onOutputs) {
        this.active = true
        this.start = time - (onOutputs - 1) * this.step - this.step / 2
        events.push({ type: 'runStarted', start: this.start })
      }
    } else {
      this.below += 1
      this.above = 0
      if (this.active && this.below >= offOutputs) {
        events.push(this.close(time - (offOutputs - 1) * this.step - this.step / 2))
      }
    }
    return events
  }

  /** The audio is over: close the run in progress, if any. */
  flush(): SegmentEvent[] {
    if (!this.active) return []
    // Answers below the threshold at the very end are not part of the run.
    return [this.close(this.lastTime - this.below * this.step + this.step / 2)]
  }

  private close(end: number): SegmentEvent {
    this.active = false
    this.above = 0
    this.below = 0
    const type = end - this.start >= this.cfg.minRunSec ? 'runEnded' : 'runDiscarded'
    return { type, start: this.start, end }
  }
}
