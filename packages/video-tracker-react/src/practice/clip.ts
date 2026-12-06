import type { PracticeSnapshot } from './recorder'

/** A part of the picture, as fractions of its width and height from the top left. */
export interface ClipCrop {
  x: number
  y: number
  w: number
  h: number
}

export interface ExportOptions {
  /** The part of the clip to keep, seconds from its start. */
  start: number
  end: number
  /** The part of the picture to keep. */
  crop?: ClipCrop
  /** A picture of the whole frame's size to lay over each frame (a drawing), cropped with it. */
  overlay?: OffscreenCanvas
  /** A small picture for the watermark's corner, drawn beside its text. */
  logo?: CanvasImageSource
  onProgress?: (fraction: number) => void
}

/**
 * Packs the snapshot's encoded frames into an MP4 as they are, with no
 * decoding: this is what the replay plays. The library is imported here,
 * so only a page that practises loads it.
 */
export async function muxSnapshot(snapshot: PracticeSnapshot): Promise<Blob> {
  const { BufferTarget, EncodedPacket, EncodedVideoPacketSource, Mp4OutputFormat, Output } =
    await import('mediabunny')
  const target = new BufferTarget()
  const output = new Output({ format: new Mp4OutputFormat(), target })
  const source = new EncodedVideoPacketSource(snapshot.codec)
  output.addVideoTrack(source, { frameRate: 30 })
  await output.start()
  let first = true
  for (const { chunk, time } of snapshot.chunks) {
    const packet = EncodedPacket.fromEncodedChunk(chunk).clone({ timestamp: time })
    await source.add(packet, first ? { decoderConfig: snapshot.config } : undefined)
    first = false
  }
  await output.finalize()
  return new Blob([target.buffer ?? new ArrayBuffer(0)], { type: 'video/mp4' })
}

/**
 * Small pictures of a clip at even steps along it, as image addresses, for
 * the timeline's strip.
 */
export async function clipThumbnails(clip: Blob, count: number, height = 88): Promise<string[]> {
  const { ALL_FORMATS, BlobSource, CanvasSink, Input } = await import('mediabunny')
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(clip) })
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track) return []
    const duration = await track.computeDuration()
    const sink = new CanvasSink(track, { height: Math.round(height) })
    const times = Array.from({ length: count }, (_, i) => ((i + 0.5) / count) * duration)
    const urls: string[] = []
    for await (const wrapped of sink.canvasesAtTimestamps(times)) {
      const source = wrapped?.canvas
      // The sink may draw on an offscreen canvas, which has no image address: copy it.
      const copy = document.createElement('canvas')
      if (source) {
        copy.width = source.width
        copy.height = source.height
        copy.getContext('2d')?.drawImage(source, 0, 0)
      }
      urls.push(source ? copy.toDataURL('image/jpeg', 0.6) : '')
    }
    return urls
  } finally {
    input.dispose()
  }
}

const even = (value: number) => Math.max(2, Math.round(value / 2) * 2)

/**
 * The part of a clip to keep, cropped, with the Go Juggle watermark burned
 * into its corner, as an MP4. Never mirrored: a saved clip shows the real
 * hands.
 */
export async function exportClip(clip: Blob, options: ExportOptions): Promise<Blob> {
  const { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output } =
    await import('mediabunny')
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(clip) })
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track) throw new Error('The clip has no video.')
    const { crop } = options
    const width = await track.getDisplayWidth()
    const height = await track.getDisplayHeight()
    const rect = crop
      ? {
          left: Math.round(crop.x * width) & ~1,
          top: Math.round(crop.y * height) & ~1,
          width: even(crop.w * width),
          height: even(crop.h * height),
        }
      : undefined
    const outWidth = rect?.width ?? width
    const outHeight = rect?.height ?? height
    const canvas = new OffscreenCanvas(outWidth, outHeight)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('This browser cannot draw the clip.')
    const target = new BufferTarget()
    const output = new Output({ format: new Mp4OutputFormat(), target })
    const conversion = await Conversion.init({
      input,
      output,
      trim: { start: options.start, end: options.end },
      video: {
        ...(rect ? { crop: rect } : {}),
        codec: 'avc',
        forceTranscode: true,
        processedWidth: outWidth,
        processedHeight: outHeight,
        process: (sample) => {
          ctx.drawImage(sample.toCanvasImageSource(), 0, 0, outWidth, outHeight)
          const { overlay } = options
          if (overlay) {
            const part = crop ?? { x: 0, y: 0, w: 1, h: 1 }
            ctx.drawImage(
              overlay,
              part.x * overlay.width,
              part.y * overlay.height,
              part.w * overlay.width,
              part.h * overlay.height,
              0,
              0,
              outWidth,
              outHeight,
            )
          }
          drawWatermark(ctx, outWidth, outHeight, options.logo)
          return canvas
        },
      },
    })
    if (!conversion.isValid) throw new Error('This browser cannot save the clip.')
    conversion.onProgress = options.onProgress
    await conversion.execute()
    return new Blob([target.buffer ?? new ArrayBuffer(0)], { type: 'video/mp4' })
  } finally {
    input.dispose()
  }
}

/** The Go Juggle mark in the bottom right of a picture of this size. */
function drawWatermark(
  ctx: OffscreenCanvasRenderingContext2D,
  width: number,
  height: number,
  logo?: CanvasImageSource,
) {
  const size = Math.max(12, Math.round(Math.min(width, height) * 0.035))
  const margin = Math.round(size * 1.1)
  ctx.save()
  ctx.font = `700 ${size}px sans-serif`
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'right'
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)'
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)'
  ctx.shadowBlur = size * 0.3
  const y = height - margin
  ctx.fillText('Go Juggle', width - margin, y)
  if (logo) {
    const textWidth = ctx.measureText('Go Juggle').width
    ctx.drawImage(logo, width - margin - textWidth - size * 1.3, y - size / 2, size, size)
  }
  ctx.restore()
}

export interface AnnotatedOptions {
  /** The part of the video to keep, seconds of the video's own clock. */
  start: number
  end: number
  /** Draws over a frame, given the video time it shows and the picture's size in pixels. */
  draw: (
    ctx: OffscreenCanvasRenderingContext2D,
    time: number,
    width: number,
    height: number,
  ) => void
  logo?: CanvasImageSource
  onProgress?: (fraction: number) => void
}

/**
 * A video with something drawn over each frame (the analysis's flights and
 * hands) and the Go Juggle watermark, as an MP4. Frames are decoded one by
 * one, so the drawing gets each frame's own time.
 */
export async function exportAnnotated(source: Blob, options: AnnotatedOptions): Promise<Blob> {
  const {
    ALL_FORMATS,
    BlobSource,
    BufferTarget,
    CanvasSource,
    Input,
    Mp4OutputFormat,
    Output,
    QUALITY_HIGH,
    VideoSampleSink,
  } = await import('mediabunny')
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(source) })
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track) throw new Error('The video has no picture.')
    const width = even(await track.getDisplayWidth())
    const height = even(await track.getDisplayHeight())
    const canvas = new OffscreenCanvas(width, height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('This browser cannot draw the video.')
    const target = new BufferTarget()
    const output = new Output({ format: new Mp4OutputFormat(), target })
    const frames = new CanvasSource(canvas, { codec: 'avc', bitrate: QUALITY_HIGH })
    output.addVideoTrack(frames, { frameRate: 30 })
    await output.start()
    const length = Math.max(options.end - options.start, 0.001)
    for await (const sample of new VideoSampleSink(track).samples(options.start, options.end)) {
      sample.draw(ctx, 0, 0, width, height)
      options.draw(ctx, sample.timestamp, width, height)
      drawWatermark(ctx, width, height, options.logo)
      await frames.add(Math.max(0, sample.timestamp - options.start), sample.duration)
      options.onProgress?.(Math.min(1, (sample.timestamp - options.start) / length))
      sample.close()
    }
    await output.finalize()
    return new Blob([target.buffer ?? new ArrayBuffer(0)], { type: 'video/mp4' })
  } finally {
    input.dispose()
  }
}
