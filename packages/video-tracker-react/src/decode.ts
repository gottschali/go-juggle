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
  /** Every frame, in the order they are shown. Each must be closed. */
  all(): AsyncIterable<VideoSample>
  close(): void
}

/**
 * Opens the file a video element is playing for decoding, or says why not
 * by returning undefined: no WebCodecs in this browser, a container the
 * demuxer does not read, a codec the browser plays but does not decode
 * here. The caller then steps through the video element instead.
 *
 * The library is imported here, so only a page that analyses a video loads
 * it.
 */
export async function openFrameDecoder(video: HTMLVideoElement): Promise<FrameDecoder | undefined> {
  if (!('VideoDecoder' in globalThis) || !video.currentSrc) return undefined
  try {
    const { ALL_FORMATS, BlobSource, Input, VideoSampleSink } = await import('mediabunny')
    // A chosen file is a blob URL, and fetching that copies nothing.
    const file = await (await fetch(video.currentSrc)).blob()
    const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) })
    const track = await input.getPrimaryVideoTrack()
    if (!track || !(await track.canDecode())) {
      input.dispose()
      return undefined
    }
    const sink = new VideoSampleSink(track)
    const codec = (await track.getCodecParameterString()) ?? 'unknown'
    const hdr = (await track.hasHighDynamicRange()) ? ', HDR' : ''
    return {
      format: `${track.codec ?? 'unknown codec'} (${codec})${hdr}`,
      at: (times) => sink.samplesAtTimestamps(times),
      all: () => sink.samples(),
      close: () => input.dispose(),
    }
  } catch {
    return undefined
  }
}
