import {
  MOTION_FPS,
  findRuns as runsIn,
  type Image,
  type JugglingRun,
  type MotionFrame,
  type PoseFrame,
} from '@gojuggle/video-tracker-core'
import { openFrameDecoder, type FrameDecoder } from './decode'
import {
  canvasFor,
  isDue,
  MotionReader,
  POSE_WIDTH,
  type Draw,
  type PictureRegion,
} from './motionReader'
import type { PoseAssets } from './pose'
import { createPoseRunner } from './poseRunner'
import {
  DECODED_THE_SAME,
  FRAME_WAIT_MS,
  MAX_MISSES,
  aborted,
  across,
  allTheSame,
  noPicture,
  once,
  seekShown,
  sleep,
} from './reading'

export interface FindRunsOptions {
  /** The pose model, which says where the juggler's head is. */
  pose: PoseAssets
  /** The file behind the address, when the user picked one: read as it is. */
  file?: Blob
  /** The part of the picture to look at, when the user marked it. */
  region?: PictureRegion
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

/** Frames from across the video that tell whether the browser hands over its picture. */
const SAMPLES = 15
/** How long the video element may take to load, milliseconds, when it is needed. */
const LOAD_WAIT_MS = 30_000

/** A video's frames, however this browser reads them. */
interface Reader {
  decoder: RunScan['decoder']
  /** Seconds. */
  duration: number
  width: number
  height: number
  /** The frames at these times. Each can be drawn until the next one is asked for. */
  at(times: number[]): AsyncIterable<Draw>
  /** Ten frames a second, in order, likewise. */
  all(): AsyncIterable<{ t: number; draw: Draw }>
  close(): void
}

/** Reads the frames by decoding the file. */
async function decodingReader(decoder: FrameDecoder, signal?: AbortSignal): Promise<Reader> {
  return {
    decoder: 'webcodecs',
    ...(await decoder.measure()),
    async *at(times) {
      for await (const sample of decoder.at(times)) {
        try {
          if (signal?.aborted) throw aborted()
          if (sample) yield (ctx, w, h) => sample.draw(ctx, 0, 0, w, h)
        } finally {
          sample?.close()
        }
      }
    },
    async *all() {
      let last = -Infinity
      let read = 0
      for await (const sample of decoder.all()) {
        try {
          if (signal?.aborted) throw aborted()
          const t = sample.timestamp
          // Frames before the video's start are decoded but never shown.
          if (t < 0 || !isDue(t, last)) continue
          last = t
          yield { t, draw: (ctx, w, h) => sample.draw(ctx, 0, 0, w, h) }
          // The page gets a turn now and then, to draw the progress.
          if (++read % 30 === 0) await sleep(0)
        } finally {
          sample.close()
        }
      }
    },
    close: () => decoder.close(),
  }
}

/**
 * Reads the frames by stepping a video element through them: one of its
 * own, so that the one on the page can be played meanwhile.
 */
async function steppingReader(
  src: string,
  signal?: AbortSignal,
): Promise<Reader & { video: HTMLVideoElement }> {
  if (signal?.aborted) throw aborted()
  const video = document.createElement('video')
  const close = () => {
    video.removeAttribute('src')
    video.load()
  }
  try {
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    const loaded = once(video, 'loadedmetadata', signal)
    video.src = src
    await Promise.race([
      loaded,
      sleep(LOAD_WAIT_MS).then(() => {
        throw new Error('The browser did not load the video.')
      }),
    ])
    if (!Number.isFinite(video.duration) || video.videoWidth <= 0) {
      throw new Error('The browser does not say how long or how large the video is.')
    }
  } catch (error) {
    close()
    throw error
  }
  const draw: Draw = (ctx, w, h) => ctx.drawImage(video, 0, 0, w, h)
  let misses = 0
  /** Goes to a time, and says that of the frame shown there, if the browser does. */
  const show = async (t: number) => {
    if (signal?.aborted) throw aborted()
    const shown = await seekShown(video, t, misses < MAX_MISSES ? FRAME_WAIT_MS : 0, signal)
    misses = shown === undefined ? misses + 1 : 0
    return shown
  }
  return {
    video,
    decoder: 'seek',
    duration: video.duration,
    width: video.videoWidth,
    height: video.videoHeight,
    async *at(times) {
      for (const t of times) {
        await show(t)
        yield draw
      }
    },
    async *all() {
      let last = -Infinity
      for (let k = 0; k / MOTION_FPS < video.duration; k++) {
        const t = (await show(k / MOTION_FPS)) ?? k / MOTION_FPS
        // The same frame again: nothing would have moved in it.
        if (t <= last) continue
        last = t
        yield { t, draw }
      }
    },
    close,
  }
}

/** A few frames from across the video. */
async function samplesOf(video: Reader): Promise<Image[]> {
  const { ctx, width, height } = canvasFor(video, POSE_WIDTH)
  const samples: Image[] = []
  for await (const draw of video.at(across(0, video.duration, SAMPLES))) {
    draw(ctx, width, height)
    samples.push(ctx.getImageData(0, 0, width, height))
  }
  return samples
}

/**
 * Opens a video for reading, the fastest way that gives its picture. Which
 * one that is shows in a few frames, before the long pass over all of them.
 */
async function openReader(src: string, file?: Blob, signal?: AbortSignal): Promise<Reader> {
  const opened = await openFrameDecoder(src, file)
  let format = 'format unknown'
  /** Why the frames are not decoded from the file, when they are not. */
  let notDecoded: string
  if (typeof opened === 'string') {
    notDecoded = opened
  } else {
    format = opened.format
    try {
      const reader = await decodingReader(opened, signal)
      const samples = await samplesOf(reader)
      if (samples.length > 0 && !allTheSame(samples)) return reader
      notDecoded = DECODED_THE_SAME
    } catch (error) {
      notDecoded = `decoding it failed (${error instanceof Error ? error.message : String(error)})`
    }
    opened.close()
  }
  const reader = await steppingReader(src, signal)
  try {
    const samples = await samplesOf(reader)
    if (!allTheSame(samples)) return reader
    throw noPicture(`${samples.length} frames from across it all came out the same`, {
      video: reader.video,
      format,
      notDecoded,
      sample: samples[0],
    })
  } catch (error) {
    reader.close()
    throw error
  }
}

/**
 * Splits the video at an address into its runs of juggling, roughly,
 * without tracking a ball: a quick pass over the whole recording (see the
 * core's runs.ts), for the analysis to be pointed at one run. Where the
 * browser can, the frames are decoded from the file; otherwise a video
 * element is stepped through, which takes far longer. That is settled at
 * the start: an error on the way is an error, not a reason to start over.
 */
export async function findRuns(src: string, options: FindRunsOptions): Promise<RunScan> {
  const { onProgress, signal } = options
  const startedAt = performance.now()
  const video = await openReader(src, options.file, signal)
  try {
    const runner = await createPoseRunner(options.pose)
    const reader = new MotionReader(runner, video)
    try {
      for await (const { t, draw } of video.all()) {
        await reader.take(t, draw, options.region)
        onProgress?.(Math.min(1, t / video.duration))
      }
      await runner.finish()
    } finally {
      runner.close()
    }
    const { frames, faces } = reader
    onProgress?.(1)
    return {
      runs: runsIn(frames, faces),
      duration: video.duration,
      decoder: video.decoder,
      elapsedMs: performance.now() - startedAt,
      seen: { ...reader.size, frames, faces },
    }
  } finally {
    video.close()
  }
}
