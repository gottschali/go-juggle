import { describe, expect, it } from 'vitest'
import {
  animatableHeights,
  buildPreview,
  HAND_HALF_WIDTH,
  HAND_ROOM,
  previewQueries,
  sampleFrame,
  vanillaInput,
} from './patternPreview'
import { fetchLadder, fetchSiteswapInfo } from '../api/siteswap'

const frameOf = (pattern: number[], seconds: number) => {
  const model = buildPreview(vanillaInput(pattern))!
  const out = new Float64Array(2 * (model.orbits.length + 2))
  sampleFrame(model, seconds, out)
  return { model, out }
}

describe('animatableHeights', () => {
  it('reads one throw a beat', async () => {
    expect(animatableHeights(await fetchSiteswapInfo('531'))).toEqual([5, 3, 1])
  })

  it('reads a 0 as a rest, not as a sync beat', async () => {
    expect(animatableHeights(await fetchSiteswapInfo('501'))).toEqual([5, 0, 1])
    expect(animatableHeights(await fetchSiteswapInfo('9120'))).toEqual([9, 1, 2, 0])
  })

  it('rejects what the animator does not draw yet', async () => {
    for (const p of ['(4,4)', '[43]23', '<3p|3p>', '54']) {
      expect(animatableHeights(await fetchSiteswapInfo(p)), p).toBeNull()
    }
  })
})

describe('vanillaInput', () => {
  it.each([
    '3',
    '42',
    '441',
    '531',
    '51',
    '504',
    '97531',
    'b97531',
    '7531',
    '645',
    '9120',
    '50505',
  ])('agrees with the engine on %s', async (pattern) => {
    const info = await fetchSiteswapInfo(pattern)
    const ladder = await fetchLadder(pattern, 'period')
    const input = vanillaInput(animatableHeights(info)!)
    expect(input.period).toBe(ladder.period)
    expect(input.fullPeriod).toBe(ladder.full_period)
    expect(input.throws).toEqual(
      ladder.throws.map(({ beat, height, orbit }) => ({ beat, height, orbit })),
    )
  })
})

describe('buildPreview', () => {
  it('has one ball per prop, colored by site orbit', () => {
    expect(buildPreview(vanillaInput([3]))!.orbits).toHaveLength(3)
    expect(buildPreview(vanillaInput([5, 3, 1]))!.orbits).toHaveLength(3)
    expect(new Set(buildPreview(vanillaInput([4, 2]))!.orbits).size).toBe(2)
  })

  it('draws nothing for an empty pattern', () => {
    expect(buildPreview(vanillaInput([0]))).toBeNull()
    expect(buildPreview(vanillaInput([]))).toBeNull()
  })

  it('zooms out for higher throws', () => {
    expect(buildPreview(vanillaInput([9]))!.view.size).toBeGreaterThan(
      buildPreview(vanillaInput([3]))!.view.size,
    )
  })

  it('keeps every ball and hand inside the view', () => {
    for (const pattern of [
      [3],
      [5, 3, 1],
      [9, 7, 5],
      [4, 4, 1],
      [7, 1],
      [5, 5, 2],
      [6, 4, 5],
      [11, 9, 7, 5, 3, 1],
      [5, 0, 1],
      [4, 0, 0, 0],
      [2, 0, 1, 1],
    ]) {
      const model = buildPreview(vanillaInput(pattern))!
      const { x, y, size } = model.view
      const out = new Float64Array(2 * (model.orbits.length + 2))
      for (let s = 0; s < 6; s += 0.05) {
        sampleFrame(model, s, out)
        for (let i = 0; i < out.length; i += 2) {
          const margin = HAND_HALF_WIDTH * model.ballR - 1e-6
          expect(out[i], `${pattern}`).toBeGreaterThanOrEqual(x + margin)
          expect(out[i], `${pattern}`).toBeLessThanOrEqual(x + size - margin)
          expect(out[i + 1]).toBeGreaterThanOrEqual(y + model.ballR - 1e-6)
          expect(out[i + 1]).toBeLessThanOrEqual(y + size - HAND_ROOM * model.ballR + 1e-6)
        }
      }
    }
  })
})

describe('sampleFrame', () => {
  it('loops seamlessly', () => {
    const { model, out } = frameOf([5, 3, 1], 0.4)
    const later = new Float64Array(out.length)
    sampleFrame(model, 0.4 + model.sim.loop.len / 4, later)
    expect([...later].map((v) => v.toFixed(6))).toEqual([...out].map((v) => v.toFixed(6)))
  })
})

describe('previewQueries', () => {
  const fetchModel = (pattern: string) => previewQueries.model(pattern).queryFn!({} as never)

  it('builds the parsed pattern', async () => {
    expect((await fetchModel('441'))!.orbits).toHaveLength(3)
  })

  it('is null for a pattern it cannot draw', async () => {
    expect(await fetchModel('(4,4)')).toBeNull()
    expect(await fetchModel('54')).toBeNull()
  })

  it('draws the postal codes with a 0', async () => {
    for (const p of ['2011', '5120', '9120', '015', '4000', '6020'])
      expect(await fetchModel(p), p).not.toBeNull()
  })

  it('builds one pattern at a time, in order', async () => {
    const models = await Promise.all(['3', '531', '97531'].map(fetchModel))
    expect(models.map((m) => m!.orbits.length)).toEqual([3, 3, 5])
  })
})
