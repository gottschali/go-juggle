// Offline analysis of an uploaded recording, in the browser: decode it, feed
// it to the same RunDetector that listens to the live microphone, and return
// the runs it finds.

import { RunDetector, SAMPLE_RATE, type DetectedRun } from '@gojuggle/audio-tracker-core'

/** Seconds of audio fed to the detector between two yields to the page. */
const SLICE_SEC = 10

/**
 * The file is decoded in memory as a whole, so a long video would take the
 * tab down with it; past this size the caller is told to trim it first.
 */
export const MAX_FILE_BYTES = 300 * 1024 * 1024

/** Decode an audio (or video) file and return the juggling runs in it. */
export async function analyzeAudioFile(file: File): Promise<DetectedRun[]> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error(
      `That file is ${Math.round(file.size / 1024 / 1024)} MB; the most that can be analyzed is ${MAX_FILE_BYTES / 1024 / 1024} MB`,
    )
  }
  // An OfflineAudioContext decodes without opening an output device, and
  // resamples to its own rate: the detector's.
  const context = new OfflineAudioContext(1, 1, SAMPLE_RATE)
  const audio = await context.decodeAudioData(await file.arrayBuffer())

  const mono = new Float32Array(audio.length)
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const channel = audio.getChannelData(c)
    for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / audio.numberOfChannels
  }

  const detector = new RunDetector()
  const runs: DetectedRun[] = []
  const collect = (events: ReturnType<RunDetector['push']>) => {
    for (const e of events) if (e.type === 'runEnded') runs.push(e.run)
  }
  const slice = SLICE_SEC * SAMPLE_RATE
  for (let at = 0; at < mono.length; at += slice) {
    collect(detector.push(mono.subarray(at, at + slice)))
    // Let the page paint and respond between slices of a long recording.
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  collect(detector.flush())
  return runs
}
