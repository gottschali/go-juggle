// The detector's audio front end: 16 kHz mono PCM in, one feature frame out
// every 16 ms. Training (tools/audio-model) and the browser both run this
// file, so the model never sees features computed two different ways.
//
// A frame is a log-mel spectrum with a slow running mean taken off each band.
// Subtracting the mean removes what differs between recordings and says
// nothing about juggling (the microphone's gain and colour, a steady hum or
// hiss) and leaves what changes within a second or two: the catches.

import { fft } from './fft.ts'

/** The sample rate the front end expects; resample to it first. */
export const SAMPLE_RATE = 16000
/** Samples per analysis window (32 ms). */
export const WINDOW_SIZE = 512
/** Samples between two frames (16 ms). */
export const HOP_SIZE = 256
/** Mel bands per frame. */
export const N_MELS = 32
/** Seconds between two frames. */
export const FRAME_SEC = HOP_SIZE / SAMPLE_RATE

// The band edges leave out the lowest octaves, where wind, handling noise and
// mains hum live and a catch has little energy.
const MEL_LOW_HZ = 200
const MEL_HIGH_HZ = 7600
/** Floor under the mel power before the log, about -100 dB re full scale. */
const POWER_FLOOR = 1e-10
/** A band at or below this is digital silence: the floor itself, give or take rounding. */
const SILENCE = Math.log(POWER_FLOOR) + 0.01
/** How fast the running mean follows a band: a time constant of about 2 s. */
const MEAN_RATE = FRAME_SEC / 2

const hzToMel = (hz: number) => 2595 * Math.log10(1 + hz / 700)
const melToHz = (mel: number) => 700 * (10 ** (mel / 2595) - 1)

/** Triangular mel filters over the power spectrum's bins, as [firstBin, weights]. */
function melFilters(): { start: number; weights: Float64Array }[] {
  const bins = WINDOW_SIZE / 2 + 1
  const lo = hzToMel(MEL_LOW_HZ)
  const hi = hzToMel(MEL_HIGH_HZ)
  const centers = Array.from({ length: N_MELS + 2 }, (_, i) =>
    melToHz(lo + ((hi - lo) * i) / (N_MELS + 1)),
  )
  const binHz = SAMPLE_RATE / WINDOW_SIZE
  return Array.from({ length: N_MELS }, (_, m) => {
    const [left, center, right] = [centers[m], centers[m + 1], centers[m + 2]]
    const start = Math.max(0, Math.ceil(left / binHz))
    const end = Math.min(bins - 1, Math.floor(right / binHz))
    const weights = new Float64Array(Math.max(0, end - start + 1))
    for (let k = start; k <= end; k++) {
      const hz = k * binHz
      weights[k - start] =
        hz <= center ? (hz - left) / (center - left) : (right - hz) / (right - center)
    }
    return { start, weights }
  })
}

const FILTERS = melFilters()
const HANN = Float64Array.from(
  { length: WINDOW_SIZE },
  (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WINDOW_SIZE),
)

/** The log-mel spectrum of one window of WINDOW_SIZE samples. */
export function logMel(window: Float32Array, out = new Float32Array(N_MELS)): Float32Array {
  const re = new Float64Array(WINDOW_SIZE)
  const im = new Float64Array(WINDOW_SIZE)
  for (let i = 0; i < WINDOW_SIZE; i++) re[i] = window[i] * HANN[i]
  fft(re, im)
  for (let m = 0; m < N_MELS; m++) {
    const { start, weights } = FILTERS[m]
    let power = 0
    for (let j = 0; j < weights.length; j++) {
      const k = start + j
      power += weights[j] * (re[k] * re[k] + im[k] * im[k])
    }
    out[m] = Math.log(power / WINDOW_SIZE + POWER_FLOOR)
  }
  return out
}

/**
 * Streaming front end. Push PCM in chunks of any size; `onFrame` is called
 * once per completed frame with the normalized features and the frame's
 * onset strength (how much louder the frame got than the one before, summed
 * over the bands), which the tempo estimate reads.
 *
 * The arrays handed to `onFrame` are reused: copy what you keep.
 */
export class FeatureExtractor {
  private readonly buffer = new Float32Array(WINDOW_SIZE)
  private filled = 0
  private readonly mean = new Float32Array(N_MELS)
  /** Frames with sound in them so far, per band. */
  private readonly heard = new Float32Array(N_MELS)
  private readonly prev = new Float32Array(N_MELS)
  private readonly raw = new Float32Array(N_MELS)
  private readonly frame = new Float32Array(N_MELS)
  private frames = 0
  private power = 0
  private readonly onFrame: (frame: Float32Array, onset: number) => void

  constructor(onFrame: (frame: Float32Array, onset: number) => void) {
    this.onFrame = onFrame
  }

  /** Frames emitted so far; frame i ends i * FRAME_SEC + WINDOW_SIZE / SAMPLE_RATE into the audio. */
  get frameCount(): number {
    return this.frames
  }

  /**
   * How loud the latest frame was, in dB re full scale, over the mel bands
   * only: what the model can hear, so a hum below them does not count. Not a
   * feature; NoiseMeter reads it.
   */
  get levelDb(): number {
    return 10 * Math.log10(this.power + POWER_FLOOR)
  }

  push(pcm: Float32Array): void {
    let offset = 0
    while (offset < pcm.length) {
      const take = Math.min(WINDOW_SIZE - this.filled, pcm.length - offset)
      this.buffer.set(pcm.subarray(offset, offset + take), this.filled)
      this.filled += take
      offset += take
      if (this.filled === WINDOW_SIZE) {
        this.emit()
        this.buffer.copyWithin(0, HOP_SIZE)
        this.filled = WINDOW_SIZE - HOP_SIZE
      }
    }
  }

  private emit(): void {
    logMel(this.buffer, this.raw)
    let onset = 0
    let power = 0
    for (let m = 0; m < N_MELS; m++) {
      const v = this.raw[m]
      power += Math.exp(v) - POWER_FLOOR
      if (v <= SILENCE) {
        // Digital silence (a file's lead-in, a microphone that has not
        // started yet) says nothing about the room: it is not a level to
        // measure the frames after it against.
        this.frame[m] = 0
        continue
      }
      // The mean of the frames so far while there are few of them, a running
      // mean after: one loud first frame does not set the level for seconds.
      this.heard[m] += 1
      this.mean[m] += Math.max(MEAN_RATE, 1 / this.heard[m]) * (v - this.mean[m])
      if (this.heard[m] > 1) onset += Math.max(0, v - this.prev[m])
      this.prev[m] = v
      this.frame[m] = v - this.mean[m]
    }
    this.frames += 1
    this.power = Math.max(0, power)
    this.onFrame(this.frame, onset)
  }
}
