// Brings microphone audio, which arrives at whatever rate the device runs at
// (44.1 or 48 kHz, usually), down to the rate the detector's front end
// expects. A windowed-sinc interpolator: each output sample is a weighted sum
// of the input samples around its position, low-passed so nothing above the
// new rate's half folds back.

/** Zero crossings of the sinc kept on each side of an output sample. */
const LOBES = 8

export class Resampler {
  private readonly ratio: number
  private readonly cutoff: number
  private readonly halfWidth: number
  /** Input not yet fully consumed, starting at input sample `offset`. */
  private pending = new Float32Array(0)
  private offset = 0
  /** Position of the next output sample, in input samples. */
  private position = 0

  constructor(fromRate: number, toRate: number) {
    this.ratio = fromRate / toRate
    // When going down, the low-pass sits a little under the new Nyquist.
    this.cutoff = Math.min(1, 1 / this.ratio) * 0.95
    this.halfWidth = Math.ceil(LOBES / this.cutoff)
  }

  /** Feed a chunk of input; returns the output samples it completes. */
  push(input: Float32Array): Float32Array {
    if (this.ratio === 1) return input
    const buffer = new Float32Array(this.pending.length + input.length)
    buffer.set(this.pending)
    buffer.set(input, this.pending.length)

    const end = this.offset + buffer.length
    const out: number[] = []
    // An output sample needs input up to halfWidth beyond its position.
    while (this.position + this.halfWidth < end) {
      const first = Math.max(this.offset, Math.ceil(this.position - this.halfWidth))
      const last = Math.floor(this.position + this.halfWidth)
      let sum = 0
      for (let j = first; j <= last; j++) {
        const d = j - this.position
        const x = Math.PI * this.cutoff * d
        const sinc = x === 0 ? 1 : Math.sin(x) / x
        const hann = 0.5 + 0.5 * Math.cos((Math.PI * d) / this.halfWidth)
        sum += buffer[j - this.offset] * this.cutoff * sinc * hann
      }
      out.push(sum)
      this.position += this.ratio
    }

    // Keep what the next output samples still reach back to.
    const keepFrom = Math.max(this.offset, Math.ceil(this.position - this.halfWidth))
    this.pending = buffer.slice(keepFrom - this.offset)
    this.offset = keepFrom
    return Float32Array.from(out)
  }
}
