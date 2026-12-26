// The recorder behind practice mode (ADR 0008): the camera, encoded as it
// comes into a ring of the last few minutes, shown again a constant delay
// later, and snapshotted when the juggler presses Stop.
//
// Nothing here touches React, so the UI can be tried without a camera.

/** An encoded frame of the ring, with its time in seconds from the first one. */
interface Stored {
  chunk: EncodedVideoChunk
  time: number
  key: boolean
}

export interface RecorderOptions {
  /** The camera to use: the one facing the user, or the one on the back. */
  facing: 'user' | 'environment'
  /** How far behind the live picture the view is, seconds. */
  delay: number
  /** How much of the past to keep, seconds. At least the delay and a keyframe more. */
  keep: number
  /** The height to ask the camera for: 720 where memory allows, 480 on a phone. */
  height: number
}

/** What Stop takes from the ring: references to its chunks, safe from eviction. */
export interface PracticeSnapshot {
  chunks: readonly { chunk: EncodedVideoChunk; time: number }[]
  /** The decoder configuration of the encoder, which an MP4 needs. */
  config: VideoDecoderConfig
  /** The codec in mediabunny's names. */
  codec: 'avc' | 'vp9'
  width: number
  height: number
  /** When the first frame was filmed, seconds, as onFrame tells it. */
  start: number
  /** Seconds from the first frame to the last. */
  duration: number
}

/** The frame rate is counted over this many seconds. */
const FRAME_RATE_WINDOW = 2

/** Frames of this many seconds between keyframes: also what a cut can be exact to. */
const KEYFRAME_EVERY = 1

/** The encoders to try, in order: H.264 first, as every iPhone plays it. */
const CODECS = [
  { codec: 'avc' as const, string: 'avc1.42001f', extra: { avc: { format: 'avc' as const } } },
  { codec: 'avc' as const, string: 'avc1.4d001f', extra: { avc: { format: 'avc' as const } } },
  { codec: 'vp9' as const, string: 'vp09.00.10.08', extra: {} },
]

/** Whether this browser has what practice mode is made of. */
export function practiceSupported(): boolean {
  return (
    typeof VideoEncoder !== 'undefined' &&
    typeof VideoDecoder !== 'undefined' &&
    typeof VideoFrame !== 'undefined' &&
    typeof HTMLVideoElement !== 'undefined' &&
    'requestVideoFrameCallback' in HTMLVideoElement.prototype &&
    !!navigator.mediaDevices?.getUserMedia
  )
}

async function pickEncoder(width: number, height: number, bitrate: number) {
  for (const candidate of CODECS) {
    for (const hardware of ['prefer-hardware', 'no-preference'] as const) {
      const config: VideoEncoderConfig = {
        codec: candidate.string,
        width,
        height,
        bitrate,
        framerate: 30,
        latencyMode: 'realtime',
        hardwareAcceleration: hardware,
        ...candidate.extra,
      }
      const { supported } = await VideoEncoder.isConfigSupported(config)
      if (supported) return { config, codec: candidate.codec }
    }
  }
  throw new Error('This browser cannot encode video.')
}

/**
 * Films the camera into a ring of encoded frames and shows it delayed.
 *
 * `start` asks for the camera; `attach` draws the delayed view on a canvas;
 * `snapshot` takes what the ring holds now; `stop` turns the camera off.
 * Recording goes on while a replay is watched, so the ring is never
 * cleared.
 */
export class PracticeRecorder {
  readonly width: number
  readonly height: number

  private readonly video: HTMLVideoElement
  private readonly encoder: VideoEncoder
  private readonly codec: PracticeSnapshot['codec']
  private readonly t0 = performance.now()
  private config?: VideoDecoderConfig
  private ring: Stored[] = []
  /** Chunks evicted so far, so a position in the ring outlives eviction. */
  private evicted = 0
  private lastTime = -1
  private lastKey = -Infinity
  private keepSec: number
  private delaySec: number
  private stopped = false
  private frameCallback = 0
  /** When the last frames were recorded, seconds, oldest first: the frame rate is counted from them. */
  private recent: number[] = []

  // The delayed view.
  private canvas?: HTMLCanvasElement
  private decoder?: VideoDecoder
  /** The next chunk to decode, by position since the start. */
  private cursor = -1
  private pending: VideoFrame[] = []
  private raf = 0

  /** Called when the camera ends without being asked to: unplugged, or the tab was put to sleep. */
  onEnded?: () => void
  /** Called with a message when encoding fails. */
  onError?: (message: string) => void
  /** Called with every frame recorded and when it was filmed, seconds. The frame is closed after. */
  onFrame?: (frame: VideoFrame, time: number) => void

  private readonly stream: MediaStream

  private constructor(
    stream: MediaStream,
    video: HTMLVideoElement,
    width: number,
    height: number,
    encoder: VideoEncoder,
    codec: PracticeSnapshot['codec'],
    options: RecorderOptions,
  ) {
    this.stream = stream
    this.video = video
    this.width = width
    this.height = height
    this.encoder = encoder
    this.codec = codec
    this.keepSec = options.keep
    this.delaySec = options.delay
  }

  /** Asks for the camera and starts filming. Rejects if it is refused or cannot be encoded. */
  static async start(options: RecorderOptions): Promise<PracticeRecorder> {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: options.facing,
        height: { ideal: options.height },
        frameRate: { ideal: 30, max: 30 },
      },
    })
    try {
      const video = document.createElement('video')
      video.muted = true
      video.playsInline = true
      video.autoplay = true
      video.srcObject = stream
      await video.play()
      const settings = stream.getVideoTracks()[0].getSettings()
      // H.264 wants even sizes.
      const width = (settings.width ?? video.videoWidth) & ~1
      const height = (settings.height ?? video.videoHeight) & ~1
      const bitrate = height > 480 ? 4_000_000 : 2_000_000
      const { config, codec } = await pickEncoder(width, height, bitrate)
      // The encoder's output goes to a recorder that does not exist yet.
      let recorder: PracticeRecorder | undefined
      const encoder = new VideoEncoder({
        output: (chunk, meta) => recorder?.onChunk(chunk, meta),
        error: (error) => recorder?.fail(error.message),
      })
      encoder.configure(config)
      recorder = new PracticeRecorder(stream, video, width, height, encoder, codec, options)
      recorder.begin()
      return recorder
    } catch (error) {
      stream.getTracks().forEach((track) => track.stop())
      throw error
    }
  }

  private begin() {
    this.stream.getVideoTracks()[0].addEventListener('ended', () => {
      if (!this.stopped) this.onEnded?.()
    })
    const onFrame: VideoFrameRequestCallback = (now, metadata) => {
      if (this.stopped) return
      this.frameCallback = this.video.requestVideoFrameCallback(onFrame)
      // The camera's own clock where it tells it, else when the frame arrived.
      const seconds = ((metadata.captureTime ?? now) - this.t0) / 1000
      // A backed-up encoder drops frames rather than falling further behind.
      if (this.encoder.encodeQueueSize > 6) return
      const time = Math.max(seconds, this.lastTime + 0.001)
      this.lastTime = time
      this.recent.push(time)
      while (this.recent.length > 0 && this.recent[0] < time - FRAME_RATE_WINDOW)
        this.recent.shift()
      const frame = new VideoFrame(this.video, { timestamp: Math.round(time * 1e6) })
      const keyFrame = time - this.lastKey >= KEYFRAME_EVERY
      if (keyFrame) this.lastKey = time
      this.encoder.encode(frame, { keyFrame })
      this.onFrame?.(frame, time)
      frame.close()
    }
    this.frameCallback = this.video.requestVideoFrameCallback(onFrame)
  }

  private fail(message: string) {
    if (!this.stopped) this.onError?.(message)
  }

  private onChunk(chunk: EncodedVideoChunk, meta?: EncodedVideoChunkMetadata) {
    if (meta?.decoderConfig) this.config = meta.decoderConfig
    this.ring.push({ chunk, time: chunk.timestamp / 1e6, key: chunk.type === 'key' })
    this.evict()
  }

  /** Drops the oldest whole group of pictures while the rest still spans the buffer. */
  private evict() {
    for (;;) {
      const next = this.ring.findIndex((stored, i) => i > 0 && stored.key)
      if (next < 0) return
      const newest = this.ring[this.ring.length - 1].time
      if (newest - this.ring[next].time < this.keepSec) return
      this.ring.splice(0, next)
      this.evicted += next
    }
  }

  /** Seconds since the camera started. */
  get elapsed(): number {
    return (performance.now() - this.t0) / 1000
  }

  /**
   * Frames recorded a second, over the last two seconds: what the camera
   * gives, less what a backed-up encoder dropped. A laptop's camera gives
   * fewer than it is asked for in dim light, to expose each frame longer.
   * Undefined until there are two seconds to count.
   */
  get frameRate(): number | undefined {
    const first = this.recent[0]
    const last = this.recent[this.recent.length - 1]
    if (first === undefined || this.elapsed < FRAME_RATE_WINDOW || last - first <= 0)
      return undefined
    return (this.recent.length - 1) / (last - first)
  }

  /** When the oldest frame of the ring was filmed, seconds. */
  get oldest(): number {
    return this.ring[0]?.time ?? 0
  }

  /** Seconds the ring holds now. */
  get buffered(): number {
    const first = this.ring[0]
    const last = this.ring[this.ring.length - 1]
    return first && last ? last.time - first.time : 0
  }

  setDelay(seconds: number) {
    this.delaySec = seconds
  }

  setKeep(seconds: number) {
    this.keepSec = seconds
    this.evict()
  }

  /** The ring as it is now, or undefined while it is empty. */
  snapshot(): PracticeSnapshot | undefined {
    if (!this.ring.length || !this.config) return undefined
    const first = this.ring[0].time
    return {
      chunks: this.ring.map(({ chunk, time }) => ({ chunk, time: time - first })),
      config: this.config,
      codec: this.codec,
      width: this.width,
      height: this.height,
      start: first,
      duration: this.ring[this.ring.length - 1].time - first,
    }
  }

  /** Draws the delayed view on the canvas until `detach`. */
  attach(canvas: HTMLCanvasElement) {
    this.detach()
    this.canvas = canvas
    canvas.width = this.width
    canvas.height = this.height
    const tick = () => {
      this.raf = requestAnimationFrame(tick)
      this.drawDelayed()
    }
    this.raf = requestAnimationFrame(tick)
  }

  detach() {
    cancelAnimationFrame(this.raf)
    this.canvas = undefined
    this.resetDecoder()
  }

  private resetDecoder() {
    for (const frame of this.pending) frame.close()
    this.pending = []
    this.cursor = -1
    if (this.decoder && this.decoder.state !== 'closed') this.decoder.close()
    this.decoder = undefined
  }

  private drawDelayed() {
    const canvas = this.canvas
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const target = this.elapsed - this.delaySec
    // Until the delay is built up there is no past to show: the live picture stands in.
    if (!this.config || !this.ring.length || target < this.ring[0].time) {
      if (this.video.readyState >= 2) ctx.drawImage(this.video, 0, 0, canvas.width, canvas.height)
      return
    }
    const first = this.evicted
    // Where decoding starts: the last keyframe not after the target.
    if (this.cursor < first || !this.decoder) {
      let start = 0
      for (let i = 0; i < this.ring.length && this.ring[i].time <= target; i++) {
        if (this.ring[i].key) start = i
      }
      this.resetDecoder()
      this.decoder = new VideoDecoder({
        output: (frame) => this.pending.push(frame),
        error: () => this.resetDecoder(),
      })
      this.decoder.configure(this.config)
      this.cursor = first + start
    }
    const decoder = this.decoder
    if (!decoder || decoder.state !== 'configured') return
    // Decoding a little ahead of the target keeps the frame due ready.
    while (decoder.decodeQueueSize < 8) {
      const stored = this.ring[this.cursor - this.evicted]
      if (!stored || stored.time > target + 0.25) break
      decoder.decode(stored.chunk)
      this.cursor++
    }
    // The newest frame that is due; the older ones are done with.
    let due = -1
    for (let i = 0; i < this.pending.length; i++) {
      if (this.pending[i].timestamp / 1e6 <= target) due = i
    }
    if (due < 0) return
    const frame = this.pending[due]
    ctx.drawImage(frame, 0, 0, canvas.width, canvas.height)
    for (const old of this.pending.splice(0, due + 1)) old.close()
    // Far behind (the tab was asleep): start again from a keyframe near the target.
    if (target - frame.timestamp / 1e6 > 3) this.resetDecoder()
  }

  /** Turns the camera off and forgets the ring. Snapshots already taken stay good. */
  stop() {
    this.stopped = true
    this.video.cancelVideoFrameCallback(this.frameCallback)
    this.detach()
    this.stream.getTracks().forEach((track) => track.stop())
    this.video.srcObject = null
    if (this.encoder.state !== 'closed') this.encoder.close()
    this.ring = []
  }
}
