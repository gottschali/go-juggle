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
  type Rgb,
} from '@gojuggle/video-tracker-core'

export interface AnalyzeVideoOptions {
  /**
   * Width the frames are analysed at, pixels: the quality setting. Wider
   * finds small balls more surely and places them more finely, and costs
   * time in proportion to the pixels.
   */
  width?: number
  /**
   * Playback speed while the frames are read. Below 1 leaves more time per
   * frame, so fewer are skipped on a slow device.
   */
  playbackRate?: number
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
}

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

/**
 * Tracks the balls in a video that is loaded in a video element, in the
 * browser, without the file leaving the device.
 *
 * It reads the clip twice: a few frames spread across it for the
 * background (the scene without the balls), then every frame in order as
 * the video plays, each drawn to a canvas and searched for ball candidates.
 * The tracker then runs over all of them at once.
 *
 * Frames come from requestVideoFrameCallback, which reports each one's
 * exact media time; a frame the browser skips is simply missing, which the
 * tracker tolerates. The video is left paused at its start.
 */
export async function analyzeVideo(
  video: HTMLVideoElement,
  options: AnalyzeVideoOptions = {},
): Promise<VideoAnalysis> {
  const { playbackRate = 0.5, onProgress, signal } = options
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
  const samples: Image[] = []
  for (let k = 0; k < BACKGROUND_FRAMES; k++) {
    await seek(video, (duration * (k + 0.5)) / BACKGROUND_FRAMES, signal)
    samples.push(grab())
    onProgress?.((0.1 * (k + 1)) / BACKGROUND_FRAMES)
  }
  const background = medianBackground(samples)

  await seek(video, 0, signal)
  const frames: { t: number; moving: Moving }[] = []
  const wasMuted = video.muted
  const wasRate = video.playbackRate
  video.muted = true
  video.playbackRate = playbackRate
  try {
    await new Promise<void>((resolve, reject) => {
      let handle = 0
      const stop = () => {
        video.cancelVideoFrameCallback(handle)
        video.removeEventListener('ended', finish)
        signal?.removeEventListener('abort', abort)
      }
      const finish = () => {
        stop()
        resolve()
      }
      const abort = () => {
        stop()
        reject(new DOMException('Analysis cancelled', 'AbortError'))
      }
      const onFrame: VideoFrameRequestCallback = (_now, meta) => {
        const last = frames[frames.length - 1]
        if (!last || meta.mediaTime > last.t) {
          frames.push({ t: meta.mediaTime, moving: movingPixels(grab(), background) })
          onProgress?.(0.1 + (0.8 * meta.mediaTime) / duration)
        }
        handle = video.requestVideoFrameCallback(onFrame)
      }
      handle = video.requestVideoFrameCallback(onFrame)
      video.addEventListener('ended', finish)
      signal?.addEventListener('abort', abort)
      video.play().catch(reject)
    })
  } finally {
    video.pause()
    video.muted = wasMuted
    video.playbackRate = wasRate
  }
  await seek(video, 0)

  // Everything that moves and has a ball's size first; the flights among
  // that say what colour the balls are. Then only pixels of that colour
  // count, which also finds the balls in front of a moving arm.
  const blobs = (color?: Rgb): DetectionFrame[] =>
    frames.map((f) => ({ t: f.t, detections: findBlobs(f.moving, { color }) }))
  let analysis = analyze(blobs())
  const color = ballColor(analysis)
  if (color) analysis = analyze(blobs(color))
  onProgress?.(1)
  return { analysis, width, height, frames: frames.length, duration, color }
}
