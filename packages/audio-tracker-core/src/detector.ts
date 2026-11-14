// The juggling detector's model: a small 1-D convolutional network over the
// front end's frames (features.ts). Given the last two seconds of audio it
// says how likely it is that someone is juggling in them.
//
// The weights come from tools/audio-model (train.py writes model.json, 8 bits
// a weight); this file only runs them. A few thousand multiply-adds per answer, so it needs
// no runtime beyond plain arrays.

import modelJson from './model.json' with { type: 'json' }

interface LayerSpec {
  in: number
  out: number
  kernel: number
  stride: number
  relu: boolean
  /** What one step of the layer's 8-bit weights is worth. */
  scale: number
}

/** model.json, as tools/audio-model/train.py writes it. */
export interface ModelSpec {
  nMels: number
  /** Frames the network looks at for one answer. */
  receptiveField: number
  /** Frames between two answers. */
  stride: number
  layers: LayerSpec[]
  /** Base64 int8: per layer its weights as [out][in][kernel], each a multiple of the layer's `scale`. */
  weights: string
  /** Base64 float32 little-endian: per layer its biases. */
  biases: string
  /** The logits the trainer got for its probe input, to check this implementation against. */
  probeExpected: number[]
}

interface Layer extends LayerSpec {
  /** Weights reordered to [out][kernel][in], so a tap reads its inputs in a row. */
  weights: Float32Array
  biases: Float32Array
}

function decodeBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export class JugglingModel {
  readonly nMels: number
  readonly receptiveField: number
  readonly stride: number
  private readonly layers: Layer[]

  constructor(spec: ModelSpec = modelJson) {
    this.nMels = spec.nMels
    this.receptiveField = spec.receptiveField
    this.stride = spec.stride
    const steps = new Int8Array(decodeBytes(spec.weights).buffer)
    const allBiases = new Float32Array(decodeBytes(spec.biases).buffer)
    let weightAt = 0
    let biasAt = 0
    this.layers = spec.layers.map((layer) => {
      const size = layer.out * layer.in * layer.kernel
      const weights = new Float32Array(size)
      for (let o = 0; o < layer.out; o++)
        for (let i = 0; i < layer.in; i++)
          for (let k = 0; k < layer.kernel; k++)
            weights[(o * layer.kernel + k) * layer.in + i] =
              steps[weightAt + (o * layer.in + i) * layer.kernel + k] * layer.scale
      weightAt += size
      const biases = allBiases.slice(biasAt, biasAt + layer.out)
      biasAt += layer.out
      return { ...layer, weights, biases }
    })
  }

  /**
   * P(juggling) for every position the network fits in `frames`, a row of
   * `nMels` values per frame: one answer for `receptiveField` frames, one more
   * for each further `stride` frames. Answer k speaks about the middle of
   * frames [k * stride, k * stride + receptiveField).
   */
  predict(frames: Float32Array): Float32Array {
    return this.logits(frames).map((logit) => 1 / (1 + Math.exp(-logit)))
  }

  /** `predict` before the squashing into a probability. */
  logits(frames: Float32Array): Float32Array {
    let x = frames
    let length = frames.length / this.nMels
    for (const layer of this.layers) {
      const outLength = Math.floor((length - layer.kernel) / layer.stride) + 1
      if (outLength <= 0) return new Float32Array(0)
      const y = new Float32Array(outLength * layer.out)
      const taps = layer.kernel * layer.in
      for (let t = 0; t < outLength; t++) {
        const from = t * layer.stride * layer.in
        for (let o = 0; o < layer.out; o++) {
          let sum = layer.biases[o]
          const w = o * taps
          for (let j = 0; j < taps; j++) sum += layer.weights[w + j] * x[from + j]
          y[t * layer.out + o] = layer.relu && sum < 0 ? 0 : sum
        }
      }
      x = y
      length = outLength
    }
    return x
  }
}
