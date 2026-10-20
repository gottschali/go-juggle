import { describe, expect, test } from 'vitest'
import { byteFrequencyData } from './analyser'

const N = 512

describe('byteFrequencyData', () => {
  test('silence is all zeros', () => {
    expect(byteFrequencyData(new Float32Array(N)).every((b) => b === 0)).toBe(true)
  })

  test('returns fftSize / 2 bins', () => {
    expect(byteFrequencyData(new Float32Array(N))).toHaveLength(N / 2)
  })

  test('a sine wave peaks at its own bin', () => {
    const bin = 40
    const frame = Float32Array.from({ length: N }, (_, i) => Math.sin((2 * Math.PI * bin * i) / N))
    const bytes = byteFrequencyData(frame)
    expect(Math.max(...bytes)).toBe(bytes[bin])
    // full scale: 20 log10(0.42 / 2) is about -13.6 dB, above maxDecibels
    expect(bytes[bin]).toBe(255)
    expect(bytes[bin + 10]).toBe(0)
  })

  test('is deterministic', () => {
    const frame = Float32Array.from(
      { length: N },
      (_, i) => Math.sin(i * 0.37) * 0.01 + Math.cos(i * 1.3) * 0.001,
    )
    expect(byteFrequencyData(frame)).toEqual(byteFrequencyData(frame))
  })
})
