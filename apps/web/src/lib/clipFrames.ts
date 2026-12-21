import type { GifFrame } from './gifChoreo'

// A GIF's frames, decoded one at a time to step through: the reference clip
// the animator is compared against (ClipComparePanel). Dev-only so far: it
// needs WebCodecs' ImageDecoder, which Chrome has.

// WebCodecs' ImageDecoder, which TypeScript's DOM types leave out. It hands
// out a GIF's frames one at a time, already composited.
interface FrameDecoder {
  tracks: { ready: Promise<void>; selectedTrack: { frameCount: number } | null }
  completed: Promise<void>
  decode(options: { frameIndex: number }): Promise<{ image: DecodedFrame }>
  close(): void
}
/** A VideoFrame; its duration is in microseconds. */
interface DecodedFrame {
  duration: number | null
  close(): void
}
type FrameDecoderCtor = new (init: { data: ArrayBuffer; type: string }) => FrameDecoder

/** A GIF's frames, and how many milliseconds each one shows. */
export interface GifFrames {
  frames: ImageBitmap[]
  delays: number[]
  width: number
  height: number
}

/** A GIF's bytes, frame by frame. */
export async function decodeGif(data: ArrayBuffer): Promise<GifFrames> {
  const Decoder = (globalThis as unknown as { ImageDecoder?: FrameDecoderCtor }).ImageDecoder
  if (!Decoder)
    throw new Error("this browser can't step through a GIF (no ImageDecoder); Chrome can")
  const decoder = new Decoder({ data, type: 'image/gif' })
  try {
    await decoder.tracks.ready
    await decoder.completed
    const count = decoder.tracks.selectedTrack?.frameCount ?? 0
    const frames: ImageBitmap[] = []
    const delays: number[] = []
    for (let i = 0; i < count; i++) {
      const { image } = await decoder.decode({ frameIndex: i })
      // a frame without a delay shows for 100 ms, as browsers play it
      delays.push(image.duration ? image.duration / 1000 : 100)
      frames.push(await createImageBitmap(image as unknown as ImageBitmapSource))
      image.close()
    }
    if (!frames.length) throw new Error('the GIF has no frames')
    return { frames, delays, width: frames[0].width, height: frames[0].height }
  } finally {
    decoder.close()
  }
}

// The server's dev route that fetches a Library of Juggling GIF
// (internal/web/dev_handlers.go), since the site sends no CORS headers.
const LOJ_GIF_PATH = '/api/v1/dev/loj-gif'

/** A Library of Juggling GIF, frame by frame, through the server's dev route. */
export async function fetchLojGif(url: string): Promise<GifFrames> {
  const res = await fetch(`${LOJ_GIF_PATH}?url=${encodeURIComponent(url)}`)
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { detail?: string }
    throw new Error(body.detail ?? `${res.status} ${res.statusText}`)
  }
  return decodeGif(await res.arrayBuffer())
}

/** A decoded frame's pixels, for reading the GIF (gifChoreo.ts). */
export function pixelsOf(frame: ImageBitmap): GifFrame {
  const canvas = new OffscreenCanvas(frame.width, frame.height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('no 2D canvas to read the GIF on')
  ctx.drawImage(frame, 0, 0)
  return ctx.getImageData(0, 0, frame.width, frame.height)
}
