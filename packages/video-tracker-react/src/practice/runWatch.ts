import { findRuns, type JugglingRun } from '@gojuggle/video-tracker-core'
import { isDue, MotionReader, type Draw, type PictureRegion } from '../motionReader'
import type { PoseAssets } from '../pose'
import { createPoseRunner, type PoseRunner } from '../poseRunner'

/** Faces from this long before a stretch still say how large the head in it is, seconds. */
const FACES_BEFORE = 10
/**
 * How much of the start of a stretch may have gone unwatched, seconds:
 * nobody juggles yet while the model loads.
 */
const LOADING_SEC = 10

/** The runs in a stretch of what was filmed, seconds from its start. */
export interface WatchedRuns {
  runs: JugglingRun[]
  /** Whether all of the stretch was watched, so that no run is missing for that. */
  whole: boolean
}

/**
 * Finds the runs of juggling while the camera films, so that they are
 * there the moment the juggler presses Stop. It reads the same as findRuns
 * does from a file, without having to decode it. A frame every tenth of a
 * second is compared on the page's thread; the pose model runs beside it.
 */
export class RunWatch {
  private readonly runner: PoseRunner
  private readonly reader: MotionReader
  private last = -Infinity
  private since?: number
  private failed = false

  private constructor(runner: PoseRunner, video: { width: number; height: number }) {
    this.runner = runner
    this.reader = new MotionReader(runner, video)
  }

  /**
   * Loads the model. Rejects when it cannot be loaded, or not in a worker:
   * on the page's thread it would hold up the filming.
   */
  static async start(
    pose: PoseAssets,
    video: { width: number; height: number },
  ): Promise<RunWatch> {
    const runner = await createPoseRunner(pose)
    if (!runner.worker) {
      runner.close()
      throw new Error('The pose model does not run beside the page here.')
    }
    return new RunWatch(runner, video)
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
    if (this.failed || this.since === undefined) return undefined
    const frames = this.reader.frames.filter(({ t }) => t >= from && t <= to)
    const faces = this.reader.faces.filter(({ t }) => t >= from - FACES_BEFORE && t <= to)
    return {
      runs: findRuns(frames, faces).map(({ start, end }) => ({
        start: Math.max(0, start - from),
        end: end - from,
      })),
      whole: this.since - from <= LOADING_SEC,
    }
  }

  stop() {
    this.runner.close()
  }
}
