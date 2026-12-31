import type { VideoSample } from 'mediabunny'

/**
 * The frames of a video file, decoded one after the other with WebCodecs
 * rather than shown by a video element and waited for.
 */
export interface FrameDecoder {
  /** The frames showing at these times, seconds, in increasing order. */
  at(times: number[]): AsyncIterable<VideoSample | null>
  /** What the file holds, for a message when it cannot be read: "hevc (hvc1.2.4.L153.B0), HDR". */
  format: string
  /** How long the video is, seconds, and how large it is shown, pixels. */
  measure(): Promise<{ duration: number; width: number; height: number }>
  /** Every frame, in the order they are shown. Each must be closed. */
  all(): AsyncIterable<VideoSample>
  close(): void
}

/**
 * Opens the video at an address for decoding, or says why not in a few
 * words: no WebCodecs in this browser, a container the demuxer
 * does not read, a codec the browser plays but does not decode here. The
 * caller then steps through the video element instead.
 *
 * chosen is the file itself when the address is of one the user picked.
 *
 * The library is imported here, so only a page that analyses a video loads
 * it.
 */
export async function openFrameDecoder(src: string, chosen?: Blob): Promise<FrameDecoder | string> {
  if (!('VideoDecoder' in globalThis)) {
    return globalThis.isSecureContext
      ? 'this browser has no WebCodecs'
      : 'the page is not on https, where browsers keep WebCodecs away'
  }
  if (!src) return 'the video element has no source'
  try {
    const { ALL_FORMATS, BlobSource, Input, VideoSampleSink } = await import('mediabunny')
    // A file the user chose is read as it is. Fetching its blob URL would
    // be a connection the page's content security policy has to allow.
    const file = chosen ?? (await (await fetch(src)).blob())
    const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) })
    const track = await input.getPrimaryVideoTrack()
    if (!track) {
      input.dispose()
      return 'no video track was found in the file'
    }
    const codec = (await track.getCodecParameterString()) ?? 'unknown'
    const hdr = (await track.hasHighDynamicRange()) ? ', HDR' : ''
    const format = `${track.codec ?? 'unknown codec'} (${codec})${hdr}`
    if (!(await track.canDecode())) {
      input.dispose()
      return `the browser's WebCodecs does not decode ${format}`
    }
    const sink = new VideoSampleSink(track)
    const decoder: FrameDecoder = {
      format,
      measure: async () => ({
        duration: await track.computeDuration(),
        width: await track.getDisplayWidth(),
        height: await track.getDisplayHeight(),
      }),
      at: (times) => sink.samplesAtTimestamps(times),
      all: () => sink.samples(),
      close: () => input.dispose(),
    }
    return decoder
  } catch (error) {
    return `opening the file failed (${error instanceof Error ? error.message : String(error)})`
  }
}
