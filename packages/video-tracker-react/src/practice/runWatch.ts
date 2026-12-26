import { FACE_STALE_SEC, findRuns, type JugglingRun } from '@gojuggle/video-tracker-core'
import { isDue, MotionReader, type Draw, type PictureRegion } from '../motionReader'
import type { PoseAssets } from '../pose'
import { createPoseRunner } from '../poseRunner'

/** Faces from this long before a stretch still say how large the head in it is, seconds. */
const FACES_BEFORE = 10
/** How much of the start of a stretch may have gone unwatched, seconds. */
const MISSED_SEC = 1
/** Balls in the air for this long are an attempt, seconds, even if too short for a run. */
const ATTEMPT_SEC = 1

/** The runs in a stretch of what was filmed, seconds from its start. */
export interface WatchedRuns {
  runs: JugglingRun[]
  /** When the last attempt ended, also one too short to be among the runs. */
  lastEnd?: number
  /** Whether all of the stretch was watched, so that no run is missing for that. */
  whole: boolean
}

/**
 * Finds the runs of juggling while the camera films, so that they are
 * there the moment the juggler presses Stop. It reads the same as findRuns
 * does from a file, without having to decode it. A frame every tenth of a
 * second is compared on the page's thread; the pose model runs beside it.
 * The movement is read from the first frame on, while the model still loads:
 * the first head it finds also says where the head was shortly before.
 */
export class RunWatch {
  private readonly reader: MotionReader
  private last = -Infinity
  private since?: number
  /** Set when the model cannot be loaded, or not in a worker: on the page's thread it would hold up the filming. */
  private failed = false
  private stopped = false

  constructor(pose: PoseAssets, video: { width: number; height: number }) {
    this.reader = new MotionReader(video)
    createPoseRunner(pose).then(
      (runner) => {
        this.failed = !runner.worker
        if (this.stopped || this.failed) runner.close()
        else this.reader.runner = runner
      },
      () => {
        this.failed = true
      },
    )
  }

  /** Looks at a frame filmed at `t`, if it is time for one. The frame can be closed after. */
  push(t: number, draw: Draw, region?: PictureRegion) {
    if (this.failed || !isDue(t, this.last)) return
    this.last = t
    this.since ??= t
    this.reader.take(t, draw, region).catch(() => {
      this.failed = true
    })
  }

  /** Lets go of what was seen before `t`. */
  forget(t: number) {
    const { frames } = this.reader
    const kept = frames.findIndex((frame) => frame.t >= t)
    if (kept > 0) frames.splice(0, kept)
  }

  /** The runs filmed from one time to another; undefined when that was not watched. */
  found(from: number, to: number): WatchedRuns | undefined {
    const all = this.reader.faces
    if (this.failed || this.since === undefined || all.length === 0) return undefined
    const frames = this.reader.frames.filter(({ t }) => t >= from && t <= to)
    const faces = all.filter(({ t }) => t >= from - FACES_BEFORE && t <= to)
    const last = findRuns(frames, faces, ATTEMPT_SEC).at(-1)
    return {
      runs: findRuns(frames, faces).map(({ start, end }) => ({
        start: Math.max(0, start - from),
        end: end - from,
      })),
      lastEnd: last && last.end - from,
      whole: this.since - from <= MISSED_SEC && all[0].t - from <= FACE_STALE_SEC,
    }
  }

  stop() {
    this.stopped = true
    this.reader.runner?.close()
  }
}
