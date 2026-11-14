import { describe, expect, test } from 'vitest'
import { JugglingModel } from './detector'
import model from './model.json' with { type: 'json' }

// The input tools/audio-model/train.py's probe_input() builds: a formula, so
// both sides can make it without shipping the numbers.
function probeInput(frames: number, mels: number): Float32Array {
  const x = new Float32Array(frames * mels)
  for (let i = 0; i < frames; i++)
    for (let m = 0; m < mels; m++)
      x[i * mels + m] = 2 * Math.sin(0.37 * i + 1.3 * m) + Math.cos(0.011 * i * m)
  return x
}

describe('JugglingModel', () => {
  test('answers what the trainer answered for the same input', () => {
    const net = new JugglingModel()
    const out = net.logits(probeInput(net.receptiveField + 2 * net.stride, net.nMels))
    expect(out).toHaveLength(model.probeExpected.length)
    model.probeExpected.forEach((expected, i) => expect(out[i]).toBeCloseTo(expected, 3))
  })

  test('gives one answer per stride once the receptive field is filled', () => {
    const net = new JugglingModel()
    const frames = (n: number) => new Float32Array(n * net.nMels)
    expect(net.predict(frames(net.receptiveField - 1))).toHaveLength(0)
    expect(net.predict(frames(net.receptiveField))).toHaveLength(1)
    expect(net.predict(frames(net.receptiveField + net.stride - 1))).toHaveLength(1)
    expect(net.predict(frames(net.receptiveField + 3 * net.stride))).toHaveLength(4)
  })
})
