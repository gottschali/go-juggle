// Offline replay harness (tests and tuning only): decodes a recording and
// runs it through the detector exactly as the live microphone path would,
// returning the runs it finds.
//
// Depends on the node-only `node-web-audio-api` to decode, so it is imported
// directly by its test rather than re-exported from the package barrel.

import { OfflineAudioContext } from 'node-web-audio-api'
import { readFileSync } from 'node:fs'
import { SAMPLE_RATE } from './features.ts'
import { RunDetector, type DetectedRun, type RunDetectorOptions } from './RunDetector.ts'

/** A recording as 16 kHz mono samples. */
export async function decodeFile(filePath: string): Promise<Float32Array> {
  const buf = readFileSync(filePath)
  const bytes = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
  // An OfflineAudioContext decodes without an audio device (CI has none) and
  // resamples to its own rate.
  const context = new OfflineAudioContext(1, 1, SAMPLE_RATE)
  const audio = await context.decodeAudioData(bytes as ArrayBuffer)
  const mono = new Float32Array(audio.length)
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const channel = audio.getChannelData(c)
    for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / audio.numberOfChannels
  }
  return mono
}

/** The runs the detector finds in `pcm`, fed in microphone-sized chunks. */
export function detectRuns(pcm: Float32Array, opts: RunDetectorOptions = {}): DetectedRun[] {
  const detector = new RunDetector(opts)
  const runs: DetectedRun[] = []
  const collect = (events: ReturnType<RunDetector['push']>) => {
    for (const e of events) if (e.type === 'runEnded') runs.push(e.run)
  }
  const chunk = 683 // what a 2048-sample chunk at 48 kHz resamples to
  for (let at = 0; at < pcm.length; at += chunk)
    collect(detector.push(pcm.subarray(at, at + chunk)))
  collect(detector.flush())
  return runs
}

/** Decode a recording and return the runs in it. */
export async function replayFile(
  filePath: string,
  opts: RunDetectorOptions = {},
): Promise<DetectedRun[]> {
  return detectRuns(await decodeFile(filePath), opts)
}
