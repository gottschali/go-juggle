import {
  FACE_EVERY_SEC,
  MOTION_FPS,
  MOTION_WIDTH,
  findRuns as runsIn,
  motionFrame,
  toGray,
  type JugglingRun,
  type MotionFrame,
  type PoseFrame,
} from '@gojuggle/video-tracker-core'
import { openFrameDecoder } from './decode'
import type { PoseAssets } from './pose'
import { createPoseRunner } from './poseRunner'

export interface FindRunsOptions {
  /** The pose model, which says where the juggler's head is. */
  pose: PoseAssets
  /** The file the video element plays, when the user picked one: read as it is. */
  file?: Blob
  /** Called with how far the scan is, 0 to 1. */
  onProgress?: (progress: number) => void
  signal?: AbortSignal
}

export interface RunScan {
  runs: JugglingRun[]
  duration: number
  /** How the frames were read. */
  decoder: 'webcodecs' | 'seek'
  /** How long the scan took, milliseconds. */
  elapsedMs: number
  /** What the runs were read from, for the benchmark to try other rules on. */
  seen: { width: number; height: number; frames: MotionFrame[]; faces: PoseFrame[] }
}

/** How wide the picture the pose model gets is, pixels: the head of a juggler far away still shows. */
const POSE_WIDTH = 432

const aborted = () => new DOMException('Scan cancelled', 'AbortError')
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

function once(target: EventTarget, type: string, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const done = () => {
      signal?.removeEventListener('abort', abort)
      resolve()
    }
    const abort = () => {
      target.removeEventListener(type, done)
      reject(aborted())
    }
    target.addEventListener(type, done, { once: true })
    signal?.addEventListener('abort', abort, { once: true })
  })
}

/**
 * Splits a video into its runs of juggling, roughly, without tracking a
 * ball: a quick pass over the whole recording (see the core's runs.ts),
 * for the analysis to be pointed at one run. Where the browser can, the
 * frames are decoded from the file; otherwise the video element is stepped
 * through. The video is left paused at its start.
 */
export async function findRuns(
  video: HTMLVideoElement,
  options: FindRunsOptions,
): Promise<RunScan> {
  const { onProgress, signal } = options
  if (video.readyState < 1) await once(video, 'loadedmetadata', signal)
  const { duration, videoWidth, videoHeight } = video
  if (!Number.isFinite(duration) || duration <= 0 || videoWidth <= 0) {
    throw new Error('The video has not loaded yet.')
  }
  const startedAt = performance.now()
  const canvas = (w: number) => {
    const c = document.createElement('canvas')
    c.width = Math.min(w, videoWidth)
    c.height = Math.round((videoHeight * c.width) / videoWidth)
    const ctx = c.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('No 2D canvas available')
    return { canvas: c, ctx, width: c.width, height: c.height }
  }
  const small = canvas(MOTION_WIDTH)
  const large = canvas(POSE_WIDTH)

  let frames: MotionFrame[] = []
  let before = new Uint8Array(small.width * small.height)
  let after = new Uint8Array(small.width * small.height)
  let first = true
  let lastAt = -Infinity
  let lastPoseAt = -Infinity
  let runner = await createPoseRunner(options.pose)

  /** Whether the frame at `t` is one to read: ten a second. */
  const wanted = (t: number) => t - lastAt >= 1 / MOTION_FPS - 0.005
  /** The frame at `t`, drawn by `draw` onto the canvas it is given. */
  const take = async (
    t: number,
    draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  ) => {
    lastAt = t
    draw(small.ctx, small.width, small.height)
    toGray(small.ctx.getImageData(0, 0, small.width, small.height).data, after)
    if (!first) frames.push(motionFrame(before, after, small.width, small.height, t))
    first = false
    ;[before, after] = [after, before]
    if (t - lastPoseAt >= FACE_EVERY_SEC) {
      lastPoseAt = t
      draw(large.ctx, large.width, large.height)
      await runner.push(large.canvas, large.canvas, t, large.width, large.height)
    }
    onProgress?.(Math.min(1, t / duration))
  }
  /** Starts over, the poses of the frames read so far forgotten with them. */
  const restart = async () => {
    frames = []
    first = true
    lastAt = lastPoseAt = -Infinity
    runner.close()
    runner = await createPoseRunner(options.pose)
  }

  const decodeAll = async (): Promise<boolean> => {
    const decoder = await openFrameDecoder(video, options.file)
    if (typeof decoder === 'string') return false
    try {
      let taken = 0
      for await (const sample of decoder.all()) {
        if (signal?.aborted) {
          sample.close()
          throw aborted()
        }
        const t = sample.timestamp
        if (wanted(t)) {
          await take(t, (ctx, w, h) => sample.draw(ctx, 0, 0, w, h))
          // The page gets a turn now and then, to draw the progress.
          if (++taken % 30 === 0) await sleep(0)
        }
        sample.close()
      }
      return frames.length > 0
    } catch (error) {
      if (signal?.aborted) throw error
      return false
    } finally {
      decoder.close()
    }
  }

  const seekAll = async () => {
    for (let t = 0; t < duration; t += 1 / MOTION_FPS) {
      if (signal?.aborted) throw aborted()
      const seeked = once(video, 'seeked', signal)
      video.currentTime = t
      await seeked
      await take(t, (ctx, w, h) => ctx.drawImage(video, 0, 0, w, h))
    }
  }

  video.pause()
  let decoder: RunScan['decoder'] = 'webcodecs'
  let poses: PoseFrame[]
  try {
    if (!(await decodeAll())) {
      decoder = 'seek'
      await restart()
      await seekAll()
    }
    poses = await runner.finish()
  } finally {
    runner.close()
  }
  video.currentTime = 0
  // The faces were found in the larger picture.
  const scale = small.width / large.width
  const faces = poses.map((p) =>
    p.face
      ? { t: p.t, face: { x: p.face.x * scale, y: p.face.y * scale, r: p.face.r * scale } }
      : { t: p.t },
  )
  onProgress?.(1)
  return {
    runs: runsIn(frames, faces),
    duration,
    decoder,
    elapsedMs: performance.now() - startedAt,
    seen: { width: small.width, height: small.height, frames, faces },
  }
}
