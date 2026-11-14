import { describe, expect, test } from 'vitest'
import { fileURLToPath } from 'node:url'
import { FRAME_SEC } from './features'
import { NoiseMeter, NOISY_DB } from './noise'
import { RunDetector } from './RunDetector'
import { decodeFile } from './replay'

const dataDir = fileURLToPath(new URL('../data/', import.meta.url))
const frames = (seconds: number) => Math.round(seconds / FRAME_SEC)

describe('NoiseMeter', () => {
  test('has no answer until it has heard half a second', () => {
    const meter = new NoiseMeter()
    for (let i = 0; i < frames(0.3); i++) meter.push(-60)
    expect(meter.floorDb).toBeNull()
    for (let i = 0; i < frames(0.3); i++) meter.push(-60)
    expect(meter.floorDb).toBe(-60)
  })

  test('catches over a quiet room do not raise the floor', () => {
    const meter = new NoiseMeter()
    // A loud click every fifth of a second, quiet in between.
    for (let i = 0; i < frames(5); i++) meter.push(i % frames(0.2) < 3 ? -15 : -70)
    expect(meter.floorDb).toBe(-70)
  })

  test('follows the room within a few seconds, up and down', () => {
    const meter = new NoiseMeter()
    for (let i = 0; i < frames(4); i++) meter.push(-70)
    for (let i = 0; i < frames(4); i++) meter.push(-30)
    expect(meter.floorDb).toBe(-30)
    for (let i = 0; i < frames(1); i++) meter.push(-70)
    expect(meter.floorDb).toBe(-70)
  })

  test('digital silence is not a room', () => {
    const meter = new NoiseMeter()
    for (let i = 0; i < frames(2); i++) meter.push(-100)
    expect(meter.floorDb).toBeNull()
  })
})

/** The loudest the detector's noise floor gets over a recording. */
function loudestFloor(pcm: Float32Array): number {
  const detector = new RunDetector()
  let loudest = -Infinity
  for (let at = 0; at < pcm.length; at += 683) {
    detector.push(pcm.subarray(at, at + 683))
    loudest = Math.max(loudest, detector.noiseDb ?? -Infinity)
  }
  return loudest
}

describe('the noise floor of recordings', () => {
  for (const file of ['3b6c.wav', 'loud3b15c.mp3', 'christian_5b50.mp3']) {
    test(`${file} is not noisy as recorded, and is with hiss over it`, async () => {
      const pcm = await decodeFile(dataDir + file)
      expect(loudestFloor(pcm)).toBeLessThan(NOISY_DB)
      // Hiss at the level where the detector starts losing these runs.
      let seed = 1
      const hiss = pcm.map((v) => {
        seed = (seed * 1664525 + 1013904223) >>> 0
        return v + 0.016 * ((seed / 2 ** 32) * 2 - 1)
      })
      expect(loudestFloor(hiss)).toBeGreaterThan(NOISY_DB)
    })
  }
})
