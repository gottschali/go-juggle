import { describe, expect, test } from 'vitest'
import { FeatureExtractor, HOP_SIZE, N_MELS, SAMPLE_RATE, WINDOW_SIZE, logMel } from './features'

const tone = (hz: number, samples: number, amplitude = 0.5) =>
  Float32Array.from(
    { length: samples },
    (_, i) => amplitude * Math.sin((2 * Math.PI * hz * i) / SAMPLE_RATE),
  )

function frames(pcm: Float32Array, chunk = pcm.length) {
  const out: { frame: Float32Array; onset: number }[] = []
  const extractor = new FeatureExtractor((frame, onset) =>
    out.push({ frame: frame.slice(), onset }),
  )
  for (let at = 0; at < pcm.length; at += chunk) extractor.push(pcm.subarray(at, at + chunk))
  return out
}

describe('logMel', () => {
  test('a higher tone lights a higher band', () => {
    const peak = (hz: number) => {
      const bands = logMel(tone(hz, WINDOW_SIZE))
      return bands.indexOf(Math.max(...bands))
    }
    expect(peak(500)).toBeLessThan(peak(2000))
    expect(peak(2000)).toBeLessThan(peak(6000))
  })
})

describe('FeatureExtractor', () => {
  test('emits a frame per hop once the first window is full', () => {
    expect(frames(new Float32Array(WINDOW_SIZE - 1))).toHaveLength(0)
    expect(frames(new Float32Array(WINDOW_SIZE))).toHaveLength(1)
    expect(frames(new Float32Array(WINDOW_SIZE + 3 * HOP_SIZE))).toHaveLength(4)
  })

  test('gives the same frames however the audio is chunked', () => {
    const pcm = tone(440, SAMPLE_RATE)
    const whole = frames(pcm)
    const chunked = frames(pcm, 100)
    expect(chunked).toHaveLength(whole.length)
    whole.forEach(({ frame }, i) => expect([...chunked[i].frame]).toEqual([...frame]))
  })

  test('a steady sound fades from the features, a new one stands out', () => {
    // A tone over the faint hiss any real microphone has.
    let seed = 3
    const hiss = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2e-4
    const pcm = tone(1000, 8 * SAMPLE_RATE, 0.1).map((v) => v + hiss())
    const click = 6 * SAMPLE_RATE
    for (let i = 0; i < 400; i++) pcm[click + i] += (i % 2 ? 0.8 : -0.8) * Math.exp(-i / 80)
    const out = frames(pcm)
    const toneBands = logMel(tone(1000, WINDOW_SIZE))
    const toneBand = toneBands.indexOf(Math.max(...toneBands))
    const clickFrame = Math.floor(click / HOP_SIZE)
    // Five seconds in, the tone has been absorbed by the running mean.
    const settled = out[Math.floor((5 * SAMPLE_RATE) / HOP_SIZE)].frame
    expect(Math.abs(settled[toneBand])).toBeLessThan(0.2)
    expect(Math.max(...out[clickFrame].frame)).toBeGreaterThan(3)
    // The click is an onset (in the frame before, whose window it sits in
    // the middle of); the steady tone before it is not.
    expect(out[clickFrame - 1].onset).toBeGreaterThan(20 * out[clickFrame - 5].onset + 20)
  })

  test('silence before the sound starts does not make the sound look loud', () => {
    // Half a second of digital silence, as a decoded file or a microphone
    // that is still starting up gives, then steady room noise.
    let seed = 7
    const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
    const pcm = Float32Array.from({ length: 3 * SAMPLE_RATE }, (_, i) =>
      i < SAMPLE_RATE / 2 ? 0 : 0.01 * noise(),
    )
    const out = frames(pcm)
    const level = (i: number) => out[i].frame.reduce((sum, v) => sum + v, 0) / N_MELS
    expect(level(5)).toBe(0)
    // Steady noise sits around its own mean from its first second on.
    for (const second of [1, 1.5, 2.5]) {
      expect(Math.abs(level(Math.floor((second * SAMPLE_RATE) / HOP_SIZE)))).toBeLessThan(0.5)
    }
  })

  test('is unmoved by the recording level', () => {
    // Broadband noise, so every band is well above the floor at both levels,
    // and long enough for the running mean to forget where it started.
    let seed = 1
    const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
    const quiet = Float32Array.from(
      { length: 20 * SAMPLE_RATE },
      (_, i) => 0.01 * noise() * (1.5 + Math.sin(i / 3000)),
    )
    const loud = quiet.map((v) => v * 20)
    const a = frames(quiet)
    const b = frames(loud)
    const last = a.length - 1
    for (let m = 0; m < N_MELS; m++) expect(b[last].frame[m]).toBeCloseTo(a[last].frame[m], 2)
  })
})
