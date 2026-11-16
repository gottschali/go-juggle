import {
  analyze,
  ballColor,
  cropImage,
  findBlobs,
  medianBackground,
  movingPixels,
  movingRegion,
  type Analysis,
  type DetectionFrame,
  type Image,
  type Moving,
  type PoseFrame,
  type Region,
  type Rgb,
} from '@gojuggle/video-tracker-core'
import { openFrameDecoder, type FrameDecoder } from './decode'
import type { PoseAssets, PoseSource } from './pose'
import { createPoseRunner, type PoseRunner } from './poseRunner'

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
  /**
   * How the frames are read. By default the file is decoded with WebCodecs
   * where the browser can, which is several times faster, and otherwise the
   * video element is stepped through; 'seek' always does the latter.
   */
  decoder?: 'seek'
  /**
   * Looks at every so manyth frame only: 2 halves the frames of a clip.
   * The balls are then placed in time and space by fewer points each, and
   * what is saved is the looking, not the decoding, which has to go through
   * every frame anyway. 1 by default.
   */
  frameStep?: number
  /**
   * False looks at the whole picture in every frame. By default only the
   * part where something moves is, found from a few frames across the clip.
   */
  crop?: boolean
  /**
   * The part of the picture to look at, when the user marked it: fractions
   * of the picture's width and height, from its top left. It takes the place
   * of the part found by what moves.
   */
  region?: { x: number; y: number; width: number; height: number }
  /**
   * The part of the clip to look at, in seconds, when the user marked it: the
   * juggling starts after the first and ends before the second. Either may be
   * left out. The times in the analysis stay those of the whole clip.
   */
  range?: { start?: number; end?: number }
  /**
   * The colour of the balls, when the user pointed at one. It is then not
   * worked out from the flights, and only that colour counts from the start.
   */
  ballColor?: Rgb
  /**
   * The file the video element is playing, when the user chose one: it is
   * decoded from this rather than fetched again from the element's URL.
   */
  file?: Blob
  /** Called with the progress, 0 to 1. */
  onProgress?: (progress: number) => void
  signal?: AbortSignal
}

export interface VideoAnalysis {
  analysis: Analysis
  /** Size of the frames as analysed: the coordinates of everything in the analysis. */
  width: number
  height: number
  /** The part of the picture that was searched for balls, when not all of it. */
  region?: Region
  /** How many frames were read, and the clip's length in seconds. */
  frames: number
  duration: number
  /** The colour the balls were found to have, if the clip showed one. */
  color?: Rgb
  /** Where the hands and face were, when the pose was estimated. */
  pose?: PoseFrame[]
  /** Whether the hands were found in a worker, beside the reading, rather than between the frames. */
  poseInWorker: boolean
  /**
   * The ball candidates the analysis was made from: everything that moves
   * and has a ball's size, and those of the balls' colour once that was
   * known. With the pose they are all the tracker needs, so a clip saved
   * as these can be analysed again without its video.
   */
  detections: { anyColor: DetectionFrame[]; ofColor?: DetectionFrame[] }
  /** How the frames were read: decoded from the file, or by stepping the video element. */
  decoder: 'webcodecs' | 'seek'
  /**
   * Where the time went, milliseconds (pose is the time the frames waited
   * for the hands: all of the model's with it on the page's thread, only what
   * it fell behind by with it in a worker): seek is getting each frame (decoded,
   * or the video element moved to it), draw putting it on the canvas at the
   * analysis size, read getting the pixels back, detect comparing them with
   * the background, look the first tracking pass that finds the balls' colour, and
   * track the analysis proper.
   */
  timing: {
    seek: number
    draw: number
    read: number
    detect: number
    pose: number
    look: number
    track: number
  }
}

/**
 * The pose is estimated no more often than this, seconds: ten times a
 * second, give or take a frame. The model takes far longer than anything
 * else done to a frame, and the analysis fills in the hands between two
 * estimates.
 */
const POSE_MIN_GAP_SEC = 0.095

/**
 * More ball candidates than this in a typical frame and the clip is given
 * up on. A clip the tracker can read has a few to a few dozen, the balls
 * and what else moves; one with a hundred or more has a background that
 * moves (grass in the wind, a camera held in the hand), every candidate
 * has to be tried against every track, and what comes out after minutes is
 * made of the noise.
 */
const MAX_CANDIDATES = 100
/** Every so manyth frame is searched for candidates while reading, to give up early. */
const CANDIDATES_EVERY = 10
/** And this many of them have to be in before it is judged. */
const CANDIDATE_SAMPLES = 20

const middle = (values: number[]): number => [...values].sort((a, b) => a - b)[values.length >> 1]

/**
 * The clip itself cannot be analysed, however its frames are read: trying
 * the other way of reading them would only say so again, later.
 */
class ClipError extends Error {}

/** What to say about a clip with a moving background. */
const tooManyCandidates = (typical: number) =>
  new ClipError(
    `Too much moves in this video to tell the balls apart: about ${typical} things the size ` +
      'of a ball in every frame. The camera has to stand still (a tripod, or leaning on ' +
      'something), in front of a background that does not move.',
  )

/** Frames spread over the clip that the background is made from. */
const BACKGROUND_FRAMES = 15
/**
 * After this many frames in which not one pixel moved the clip is given
 * up on: the browser is not handing over its picture, and reading the
 * rest would only take longer to say so.
 */
const STILL_FRAMES = 90

/**
 * Whether frames from across the clip are all one picture. No camera
 * gives the same pixels twice, so the browser did not hand over the
 * video's picture: a canvas left blank, or one frame over and over.
 */
function allTheSame(samples: Image[]): boolean {
  const first = samples[0].data
  // Every 97th value: enough of them, and no pattern a picture's rows share.
  for (const sample of samples.slice(1)) {
    for (let i = 0; i < first.length; i += 97) {
      if (Math.abs(sample.data[i] - first[i]) > 2) return false
    }
  }
  return true
}

/** The average colour of a picture, as "r, g, b". */
function averageColor(image: Image): string {
  const sum = [0, 0, 0]
  for (let i = 0; i < image.data.length; i += 4) {
    for (let c = 0; c < 3; c++) sum[c] += image.data[i + c]
  }
  return sum.map((v) => Math.round(v / (image.data.length / 4))).join(', ')
}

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

/**
 * Seeks, and waits for the frame to be shown as well: the media time of
 * that frame, or undefined when the browser did not say within waitMs.
 *
 * 'seeked' alone is not enough. On a phone the frame reaches the screen a
 * while after it, and a canvas drawn to in between gets the frame before.
 * The callback is asked for before the seek, since the frame may also come
 * first.
 */
async function seekShown(
  video: HTMLVideoElement,
  t: number,
  waitMs: number,
  signal?: AbortSignal,
): Promise<number | undefined> {
  let shown: number | undefined
  let arrived = () => {}
  const frame = new Promise<void>((resolve) => (arrived = resolve))
  const handle = video.requestVideoFrameCallback((_now, meta) => {
    shown = meta.mediaTime
    arrived()
  })
  try {
    await seek(video, t, signal)
    if (shown === undefined && waitMs > 0) await Promise.race([frame, sleep(waitMs)])
  } finally {
    if (shown === undefined) video.cancelVideoFrameCallback(handle)
  }
  return shown
}

/** How long a frame is waited for after a seek, milliseconds. */
const FRAME_WAIT_MS = 300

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
 * Where the browser can, the frames are decoded from the file itself
 * (WebCodecs), as fast as they come. Otherwise the video element is stepped
 * through by seeking, one frame interval at a time, rather than read as it
 * plays: a playing video does not wait, and with the pose model in the loop
 * only one frame in fourteen was caught. Either way every frame is had
 * however long each takes. The video is left paused at its start.
 */
export async function analyzeVideo(
  video: HTMLVideoElement,
  options: AnalyzeVideoOptions = {},
): Promise<VideoAnalysis> {
  const { onProgress, signal } = options
  const frameStep = Math.max(1, Math.round(options.frameStep ?? 1))
  if (video.readyState < 1) await once(video, 'loadedmetadata', signal)
  const { duration, videoWidth, videoHeight } = video
  const width = Math.min(options.width ?? 540, videoWidth)
  const height = Math.round((videoHeight * width) / videoWidth)
  // The part of the clip that is looked at; the rest is not read into the analysis.
  const from = Math.min(Math.max(options.range?.start ?? 0, 0), duration)
  const to = Math.min(Math.max(options.range?.end ?? duration, from), duration)
  const span = to - from
  if (span <= 0)
    throw new Error('The part of the clip to look at is empty: it ends where it starts.')
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('No 2D canvas available')
  const grab = (): Image => {
    ctx.drawImage(video, 0, 0, width, height)
    return ctx.getImageData(0, 0, width, height)
  }

  const aborted = () => new DOMException('Analysis cancelled', 'AbortError')
  let pose: PoseFrame[] = []
  let frames: { t: number; moving: Moving }[] = []
  let background: Image | undefined
  let region: Region | undefined
  /** Makes the background of frames from across the clip, and finds the part worth looking at. */
  const setBackground = (samples: Image[]) => {
    const whole = medianBackground(samples)
    if (options.region) {
      // What the user marked, in pixels of the picture as analysed.
      const x = Math.max(0, Math.floor(options.region.x * width))
      const y = Math.max(0, Math.floor(options.region.y * height))
      region = {
        x,
        y,
        width: Math.max(1, Math.min(width - x, Math.ceil(options.region.width * width))),
        height: Math.max(1, Math.min(height - y, Math.ceil(options.region.height * height))),
      }
    } else {
      region = options.crop === false ? undefined : movingRegion(samples, whole)
    }
    background = region ? cropImage(whole, region) : whole
  }
  const timing = { seek: 0, draw: 0, read: 0, detect: 0, pose: 0, look: 0, track: 0 }
  /** How many candidates the frames searched so far had. */
  let candidateCounts: number[] = []
  let runner: PoseRunner | undefined
  let lastPoseAt = -Infinity
  let poseInWorker = false
  /** Loads the pose model, when the hands are wanted. */
  const startPose = async () => {
    runner = options.pose ? await createPoseRunner(options.pose) : undefined
    lastPoseAt = -Infinity
    poseInWorker = runner?.worker ?? false
  }
  /** Waits for the hands of the frames given so far. */
  const finishPose = async () => {
    if (!runner) return
    const mark = performance.now()
    pose = await runner.finish()
    timing.pose += performance.now() - mark
  }
  let format = 'format unknown'
  /** Why the frames were not decoded from the file, when they were not. */
  let notDecoded = ''
  /** What to say when the browser gives no picture of the clip to read. */
  const noPicture = (what: string, sample?: Image) =>
    new Error(
      `This browser plays the video but gives no picture of it to analyse: ${what}` +
        (sample ? ` (average colour ${averageColor(sample)})` : '') +
        `. The video is ${videoWidth} by ${videoHeight}, ${format}.` +
        (notDecoded ? ` It was stepped through because ${notDecoded}.` : '') +
        // Mozilla's bug 1526207: a video drawn to a canvas comes out blank there.
        (/Android.*Firefox/.test(navigator.userAgent)
          ? ' Firefox for Android is known to do this; Chrome reads the video.'
          : ''),
    )
  /** One frame, already on the canvas: its balls, and every so often the hands. */
  const take = async (t: number, poseSource: PoseSource, progress: number) => {
    if (!background) return
    let mark = performance.now()
    const pixels = region
      ? ctx.getImageData(region.x, region.y, region.width, region.height)
      : ctx.getImageData(0, 0, width, height)
    timing.read += performance.now() - mark
    mark = performance.now()
    const moving = movingPixels(pixels, background)
    frames.push({ t, moving })
    if (frames.length % CANDIDATES_EVERY === 0) {
      candidateCounts.push(findBlobs(moving).length)
      if (
        candidateCounts.length === CANDIDATE_SAMPLES &&
        middle(candidateCounts) > MAX_CANDIDATES
      ) {
        throw tooManyCandidates(middle(candidateCounts))
      }
    }
    timing.detect += performance.now() - mark
    if (frames.length === STILL_FRAMES && frames.every((f) => f.moving.index.length === 0)) {
      throw noPicture(`nothing changes in the first ${STILL_FRAMES} frames`)
    }
    if (runner && t - lastPoseAt >= POSE_MIN_GAP_SEC) {
      lastPoseAt = t
      mark = performance.now()
      await runner.push(canvas, poseSource, t, width, height)
      timing.pose += performance.now() - mark
    }
    onProgress?.(0.1 + 0.8 * Math.min(1, progress))
  }

  /** Reads the clip by decoding the file. False when that did not work out. */
  const decodeAll = async (decoder: FrameDecoder): Promise<boolean> => {
    try {
      const samples: Image[] = []
      const times = Array.from(
        { length: BACKGROUND_FRAMES },
        (_, k) => from + (span * (k + 0.5)) / BACKGROUND_FRAMES,
      )
      for await (const sample of decoder.at(times)) {
        if (signal?.aborted) throw aborted()
        if (!sample) continue
        sample.draw(ctx, 0, 0, width, height)
        sample.close()
        samples.push(ctx.getImageData(0, 0, width, height))
        onProgress?.((0.1 * samples.length) / BACKGROUND_FRAMES)
      }
      // A decoder that hands over blank frames is no use; the video element may do better.
      if (samples.length === 0 || allTheSame(samples)) {
        notDecoded = 'the frames decoded from the file all came out the same'
        return false
      }
      setBackground(samples)
      await startPose()
      let mark = performance.now()
      let decodedCount = 0
      for await (const sample of decoder.all()) {
        if (signal?.aborted) {
          sample.close()
          throw aborted()
        }
        const t = sample.timestamp
        const last = frames[frames.length - 1]
        // Frames after the part to look at are not needed.
        if (t > to) {
          sample.close()
          break
        }
        // Frames before the clip's start, or the part to look at, are decoded but never shown.
        const shown = t >= from && (!last || t > last.t) && decodedCount++ % frameStep === 0
        timing.seek += performance.now() - mark
        mark = performance.now()
        if (shown) sample.draw(ctx, 0, 0, width, height)
        sample.close()
        timing.draw += performance.now() - mark
        if (shown) await take(t, canvas, (t - from) / span)
        // The page gets a turn now and then, to draw the progress.
        if (frames.length % 30 === 0) await sleep(0)
        mark = performance.now()
      }
      await finishPose()
      return frames.length > 0
    } catch (error) {
      if (signal?.aborted || error instanceof ClipError) throw error
      notDecoded = `decoding it failed (${error instanceof Error ? error.message : String(error)})`
      return false
    } finally {
      decoder.close()
      runner?.close()
      runner = undefined
    }
  }

  /** Reads the clip by stepping the video element through it. */
  const seekAll = async (): Promise<void> => {
    await seek(video, 0, signal)
    const step = await frameInterval(video, signal)
    const samples: Image[] = []
    let reported = 0
    for (let k = 0; k < BACKGROUND_FRAMES; k++) {
      const at = from + (span * (k + 0.5)) / BACKGROUND_FRAMES
      if ((await seekShown(video, at, FRAME_WAIT_MS, signal)) !== undefined) reported++
      samples.push(grab())
      onProgress?.((0.1 * (k + 1)) / BACKGROUND_FRAMES)
    }
    if (allTheSame(samples)) {
      throw noPicture(
        `${samples.length} frames from across it all came out the same, ` +
          `${reported} of them reported as shown`,
        samples[0],
      )
    }
    setBackground(samples)
    await startPose()
    try {
      // The middle of each frame's time slot, so that rounding cannot land a
      // seek on the frame before or after.
      // A browser that does not report the frame a seek shows is not waited
      // for again after a few tries: waiting costs more than the frames do.
      let misses = 0
      for (let target = from + step / 2; target < to; target += step * frameStep) {
        const mark = performance.now()
        const shown = await seekShown(video, target, misses < 3 ? FRAME_WAIT_MS : 0, signal)
        misses = shown === undefined ? misses + 1 : 0
        const t = shown ?? target - step / 2
        const last = frames[frames.length - 1]
        if (last && t <= last.t) {
          timing.seek += performance.now() - mark
          continue
        }
        ctx.drawImage(video, 0, 0, width, height)
        timing.seek += performance.now() - mark
        await take(t, video, (target - from) / span)
      }
      await finishPose()
    } finally {
      runner?.close()
      runner = undefined
    }
  }

  video.pause()
  const opened =
    options.decoder === 'seek' ? 'that was asked for' : await openFrameDecoder(video, options.file)
  const decoder = typeof opened === 'string' ? undefined : opened
  if (typeof opened === 'string') notDecoded = opened
  else format = opened.format
  const decoded = decoder ? await decodeAll(decoder) : false
  if (!decoded) {
    // Whatever the decoder got through before it gave up is read again.
    pose = []
    frames = []
    candidateCounts = []
    timing.seek = timing.draw = timing.read = timing.detect = timing.pose = 0
    await seekAll()
  }
  const hadPose = options.pose !== undefined
  await seek(video, 0)

  // Everything that moves and has a ball's size first; the flights among
  // that say what colour the balls are. Then only pixels of that colour
  // count, which also finds the balls in front of a moving arm.
  const blobs = (color?: Rgb): DetectionFrame[] =>
    frames.map((f) => ({
      t: f.t,
      // Found within the region, reported in the whole picture.
      detections: findBlobs(f.moving, { color }).map((d) => ({
        ...d,
        x: d.x + (region?.x ?? 0),
        y: d.y + (region?.y ?? 0),
      })),
    }))
  const hands = hadPose ? { pose } : {}
  let mark = performance.now()
  // The first look is only for the colour and the scale, so one pass over
  // the clip does; the analysis proper starts from the gravity it measured.
  const anyColor = blobs(options.ballColor)
  // A clip too short to have been judged while it was read.
  const typical = middle(anyColor.map((f) => f.detections.length))
  if (typical > MAX_CANDIDATES) throw tooManyCandidates(typical)
  if (anyColor.every((f) => f.detections.length === 0)) {
    // Which of the two it is says where to look: a clip in which nothing
    // moves was not read properly, or the camera's own picture stood still.
    const still = frames.filter((f) => f.moving.index.length === 0).length
    const how = decoded ? 'decoded from the file' : 'read by stepping through the video'
    throw new Error(
      still === frames.length
        ? `Nothing moves in the ${frames.length} frames ${how}: every frame came out the same.`
        : `Nothing the size of a ball moves in the ${frames.length} frames ${how} ` +
            `(${still} show no movement at all). The camera has to stand still, ` +
            'and the balls stand out from what is behind them.',
    )
  }
  const firstLook = analyze(anyColor, { ...hands, passes: 1 })
  const color = options.ballColor ?? ballColor(firstLook)
  timing.look = performance.now() - mark
  mark = performance.now()
  const ofColor = color && !options.ballColor ? blobs(color) : undefined
  const analysis = analyze(ofColor ?? anyColor, {
    ...hands,
    gravityPx: firstLook.gravityPx,
  })
  timing.track = performance.now() - mark
  onProgress?.(1)
  return {
    analysis,
    width,
    height,
    region,
    frames: frames.length,
    duration,
    color,
    pose: hadPose ? pose : undefined,
    poseInWorker,
    detections: { anyColor, ofColor },
    decoder: decoded ? 'webcodecs' : 'seek',
    timing,
  }
}
