import type { Image } from '@gojuggle/video-tracker-core'

// What reading a video's pictures takes, whether for the analysis
// (analyzeVideo.ts) or for the run finder (findRuns.ts): waiting for a
// video element, and telling when the browser hands over no picture.

/** What a pass over a video that was called off rejects with. */
export const aborted = () => new DOMException('Cancelled', 'AbortError')

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Waits for a video element's event. Rejects when the video fails instead, or on the signal. */
export function once(video: HTMLVideoElement, type: string, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const over = new AbortController()
    const on = (target: EventTarget, name: string, settle: () => void) =>
      target.addEventListener(
        name,
        () => {
          over.abort()
          settle()
        },
        { signal: over.signal },
      )
    on(video, type, resolve)
    on(video, 'error', () => {
      const why = video.error?.message
      reject(new Error(`The browser could not play the video${why ? `: ${why}` : ''}.`))
    })
    if (signal) on(signal, 'abort', () => reject(aborted()))
  })
}

export async function seek(
  video: HTMLVideoElement,
  t: number,
  signal?: AbortSignal,
): Promise<void> {
  const seeked = once(video, 'seeked', signal)
  video.currentTime = t
  await seeked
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
export async function seekShown(
  video: HTMLVideoElement,
  t: number,
  waitMs: number,
  signal?: AbortSignal,
): Promise<number | undefined> {
  let shown: number | undefined
  const { promise: frame, resolve: arrived } = Promise.withResolvers<void>()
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
export const FRAME_WAIT_MS = 300

/**
 * A browser that does not report the frame a seek shows is not waited for
 * again after this many tries: waiting costs more than the frames do.
 */
export const MAX_MISSES = 3

/** The middles of `count` equal parts of a stretch of video: frames from all across it. */
export const across = (from: number, to: number, count: number): number[] =>
  Array.from({ length: count }, (_, k) => from + ((to - from) * (k + 0.5)) / count)

/**
 * Whether frames from across the clip are all one picture. No camera
 * gives the same pixels twice, so the browser did not hand over the
 * video's picture: a canvas left blank, or one frame over and over.
 */
export function allTheSame(samples: Image[]): boolean {
  const first = samples[0].data
  // Every 97th value: enough of them, and no pattern a picture's rows share.
  for (const sample of samples.slice(1)) {
    for (let i = 0; i < first.length; i += 97) {
      if (Math.abs(sample.data[i] - first[i]) > 2) return false
    }
  }
  return true
}

/** Why frames that are all the same were not taken from the decoder. */
export const DECODED_THE_SAME = 'the frames decoded from the file all came out the same'

/** The average colour of a picture, as "r, g, b". */
function averageColor(image: Image): string {
  const sum = [0, 0, 0]
  for (let i = 0; i < image.data.length; i += 4) {
    for (let c = 0; c < 3; c++) sum[c] += image.data[i + c]
  }
  return sum.map((v) => Math.round(v / (image.data.length / 4))).join(', ')
}

/** What to say when the browser gives no picture of the video to read. */
export const noPicture = (
  what: string,
  about: {
    video: HTMLVideoElement
    format: string
    /** Why the frames were not decoded from the file, when they were not. */
    notDecoded: string
    sample?: Image
  },
) =>
  new Error(
    `This browser plays the video but gives no picture of it to analyse: ${what}` +
      (about.sample ? ` (average colour ${averageColor(about.sample)})` : '') +
      `. The video is ${about.video.videoWidth} by ${about.video.videoHeight}, ${about.format}.` +
      (about.notDecoded ? ` It was stepped through because ${about.notDecoded}.` : '') +
      // Mozilla's bug 1526207: a video drawn to a canvas comes out blank there.
      (/Android.*Firefox/.test(navigator.userAgent)
        ? ' Firefox for Android is known to do this; Chrome reads the video.'
        : ''),
  )
