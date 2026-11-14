import { describe, expect, test } from 'vitest'
import { Resampler } from './resample'

const sine = (hz: number, rate: number, samples: number) =>
  Float32Array.from({ length: samples }, (_, i) => Math.sin((2 * Math.PI * hz * i) / rate))

const rms = (x: Float32Array) => Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / x.length)

function resample(input: Float32Array, from: number, to: number, chunk = input.length) {
  const resampler = new Resampler(from, to)
  const out: number[] = []
  for (let at = 0; at < input.length; at += chunk)
    out.push(...resampler.push(input.subarray(at, at + chunk)))
  return Float32Array.from(out)
}

describe('Resampler', () => {
  test('48 kHz to 16 kHz keeps a tone at its pitch and level', () => {
    const out = resample(sine(1000, 48000, 48000), 48000, 16000)
    expect(out.length).toBeGreaterThan(15900)
    expect(out.length).toBeLessThanOrEqual(16000)
    const expected = sine(1000, 16000, out.length)
    // Skip the filter's run-in at the start.
    for (let i = 200; i < out.length; i += 37) expect(out[i]).toBeCloseTo(expected[i], 2)
  })

  test('removes what the lower rate cannot carry', () => {
    // 12 kHz is above 16 kHz's Nyquist: left in, it would fold down to 4 kHz.
    const out = resample(sine(12000, 48000, 48000), 48000, 16000)
    expect(rms(out.subarray(200))).toBeLessThan(0.01)
  })

  test('44.1 kHz, a ratio that is not whole', () => {
    const out = resample(sine(440, 44100, 44100), 44100, 16000)
    const expected = sine(440, 16000, out.length)
    for (let i = 200; i < out.length; i += 41) expect(out[i]).toBeCloseTo(expected[i], 2)
  })

  test('gives the same samples however the input is chunked', () => {
    const input = sine(700, 48000, 20000)
    const whole = resample(input, 48000, 16000)
    const chunked = resample(input, 48000, 16000, 2048)
    expect(chunked).toHaveLength(whole.length)
    for (let i = 0; i < whole.length; i += 13) expect(chunked[i]).toBeCloseTo(whole[i], 6)
  })

  test('passes audio already at the target rate through', () => {
    const input = sine(700, 16000, 1000)
    expect(new Resampler(16000, 16000).push(input)).toBe(input)
  })
})
