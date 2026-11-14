import {
  analyze,
  ballColor,
  findBlobs,
  medianBackground,
  movingPixels,
  type Analysis,
  type DetectionFrame,
  type Image,
  type Moving,
  type PoseFrame,
  type Rgb,
} from '@gojuggle/video-tracker-core'
import { createPoseEstimator, type PoseAssets } from './pose'

export interface AnalyzeVideoOptions {
  /**
   * Width the frames are analysed at, pixels: the quality setting. Wider
   * finds small balls more surely and places them more finely, and costs
   * time in proportion to the pixels.
   */
  width?: number
  /**
   * Where the pose model is. Given, the juggler's hands and face are found
   * too, which tells the hands apart and keeps the balls apart through
   * them; the model is downloaded on the first use and cached.
   */
  pose?: PoseAssets
  /** Called with the progress, 0 to 1. */
  onProgress?: (progress: number) => void
  signal?: AbortSignal
}

export interface VideoAnalysis {
  analysis: Analysis
  /** Size of the frames as analysed: the coordinates of everything in the analysis. */
  width: number
  height: number
  /** How many frames were read, and the clip's length in seconds. */
  frames: number
  duration: number
  /** The colour the balls were found to have, if the clip showed one. */
  color?: Rgb
  /** Where the hands and face were, when the pose was estimated. */
  pose?: PoseFrame[]
  /** Where the time went, milliseconds. */
  timing: { seek: number; detect: number; pose: number; track: number }
}

/** The pose is estimated on every so many frames: hands need not be known to the frame. */
const POSE_EVERY = 2

/** Frames spread over the clip that the background is made from. */
const BACKGROUND_FRAMES = 15

function once(target: EventTarget, type: string, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const done = () => {
      signal?.removeEventListener('abort', abort)
      resolve()
    }
    const abort = () => {
      target.removeEventListener(type, done)
      reject(new DOMException('Analysis cancelled', 'AbortError'))
    }
    target.addEventListener(type, done, { once: true })
    signal?.addEventListener('abort', abort, { once: true })
  })
}

async function seek(video: HTMLVideoElement, t: number, signal?: AbortSignal): Promise<void> {
  const seeked = once(video, 'seeked', signal)
  video.currentTime = t
  await seeked
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/**
 * The time between two frames of the video, seconds: it plays for a moment
 * and the times of the frames shown are compared. Nothing else in a video
 * element says what its frame rate is.
 */
async function frameInterval(video: HTMLVideoElement, signal?: AbortSignal): Promise<number> {
  const times: number[] = []
  let handle: number
  const onFrame: VideoFrameRequestCallback = (_now, meta) => {
    times.push(meta.mediaTime)
    handle = video.requestVideoFrameCallback(onFrame)
  }
  handle = video.requestVideoFrameCallback(onFrame)
  const wasMuted = video.muted
  video.muted = true
  try {
    await video.play()
    for (let waited = 0; times.length < 12 && waited < 1500 && !signal?.aborted; waited += 50) {
      await sleep(50)
    }
  } finally {
    video.pause()
    video.cancelVideoFrameCallback(handle)
    video.muted = wasMuted
  }
  const gaps = times
    .slice(1)
    .map((t, k) => t - times[k])
    .filter((gap) => gap > 0)
    .sort((x, y) => x - y)
  // A frame skipped while playing doubles a gap; the smaller half are single frames.
  return gaps.length > 0 ? gaps[gaps.length >> 2] : 1 / 30
}

/** The media time of the frame now showing, if the browser says so soon enough. */
function shownFrameTime(video: HTMLVideoElement): Promise<number | undefined> {
  return new Promise((resolve) => {
    const handle = video.requestVideoFrameCallback((_now, meta) => {
      clearTimeout(timer)
      resolve(meta.mediaTime)
    })
    const timer = setTimeout(() => {
      video.cancelVideoFrameCallback(handle)
      resolve(undefined)
    }, 60)
  })
}

/**
 * Tracks the balls in a video that is loaded in a video element, in the
 * browser, without the file leaving the device.
 *
 * It reads the clip twice: a few frames spread across it for the
 * background (the scene without the balls), then every frame in order,
 * each drawn to a canvas and searched for ball candidates, and every other
 * one for the juggler's hands. The tracker then runs over all of them at
 * once.
 *
 * The frames are stepped through by seeking, one frame interval at a time,
 * rather than taken from the video as it plays: a playing video does not
 * wait, and with the pose model in the loop only one frame in fourteen was
 * caught. Stepping gets every frame however long each takes. The video is
 * left paused at its start.
 */
export async function analyzeVideo(
  video: HTMLVideoElement,
  options: AnalyzeVideoOptions = {},
): Promise<VideoAnalysis> {
  const { onProgress, signal } = options
  if (video.readyState < 1) await once(video, 'loadedmetadata', signal)
  const { duration, videoWidth, videoHeight } = video
  const width = Math.min(options.width ?? 540, videoWidth)
  const height = Math.round((videoHeight * width) / videoWidth)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('No 2D canvas available')
  const grab = (): Image => {
    ctx.drawImage(video, 0, 0, width, height)
    return ctx.getImageData(0, 0, width, height)
  }

  video.pause()
  await seek(video, 0, signal)
  const step = await frameInterval(video, signal)
  const samples: Image[] = []
  for (let k = 0; k < BACKGROUND_FRAMES; k++) {
    await seek(video, (duration * (k + 0.5)) / BACKGROUND_FRAMES, signal)
    samples.push(grab())
    onProgress?.((0.1 * (k + 1)) / BACKGROUND_FRAMES)
  }
  const background = medianBackground(samples)
  const estimator = options.pose ? await createPoseEstimator(options.pose) : undefined
  const pose: PoseFrame[] = []
  const frames: { t: number; moving: Moving }[] = []
  const timing = { seek: 0, detect: 0, pose: 0, track: 0 }
  try {
    // The middle of each frame's time slot, so that rounding cannot land a
    // seek on the frame before or after.
    // Whether the browser reports the time of a frame shown by a seek. One
    // that does not is not asked again: waiting for it costs more than the
    // frames do.
    let reports = 3
    for (let target = step / 2; target < duration; target += step) {
      let mark = performance.now()
      await seek(video, target, signal)
      const shown = reports > 0 ? await shownFrameTime(video) : undefined
      if (shown === undefined) reports--
      const t = shown ?? target - step / 2
      timing.seek += performance.now() - mark
      const last = frames[frames.length - 1]
      if (last && t <= last.t) continue
      mark = performance.now()
      frames.push({ t, moving: movingPixels(grab(), background) })
      timing.detect += performance.now() - mark
      if (estimator && frames.length % POSE_EVERY === 1) {
        mark = performance.now()
        pose.push(estimator.estimate(video, t, width, height))
        timing.pose += performance.now() - mark
      }
      onProgress?.(0.1 + (0.8 * target) / duration)
    }
  } finally {
    estimator?.close()
  }
  await seek(video, 0)

  // Everything that moves and has a ball's size first; the flights among
  // that say what colour the balls are. Then only pixels of that colour
  // count, which also finds the balls in front of a moving arm.
  const blobs = (color?: Rgb): DetectionFrame[] =>
    frames.map((f) => ({ t: f.t, detections: findBlobs(f.moving, { color }) }))
  const hands = estimator ? { pose } : {}
  const mark = performance.now()
  // The first look is only for the colour and the scale, so one pass over
  // the clip does; the analysis proper starts from the gravity it measured.
  const anyColor = blobs()
  const firstLook = analyze(anyColor, { ...hands, passes: 1 })
  const color = ballColor(firstLook)
  const analysis = analyze(color ? blobs(color) : anyColor, {
    ...hands,
    gravityPx: firstLook.gravityPx,
  })
  timing.track = performance.now() - mark
  onProgress?.(1)
  return {
    analysis,
    width,
    height,
    frames: frames.length,
    duration,
    color,
    pose: estimator ? pose : undefined,
    timing,
  }
}
