import { sampleTrack, type Spin } from '@gojuggle/animator-core'
import { describe, expect, it, vi } from 'vitest'
import { answerBuild, buildPreview, vanillaInput, type BuildRequest } from './buildPreview'
import {
  fetchPreview,
  isAnimatable,
  previewQueries,
  sampleFrame,
  sampleSpins,
  startAt,
} from './patternPreview'
import { HAND_HALF_WIDTH, HAND_ROOM, type PreviewMotion } from './previewModel'
import { ANIMATOR_DEFAULTS } from './animatorSettings'
import { fetchLadder, fetchSiteswapInfo } from '../api/siteswap'

// Node has no Worker: this one answers in place, its replies copied as a real
// one's are, which fails for anything but plain data.
vi.stubGlobal(
  'Worker',
  class {
    onmessage?: (event: { data: unknown }) => void
    postMessage(request: BuildRequest) {
      queueMicrotask(() => this.onmessage?.({ data: structuredClone(answerBuild(request)) }))
    }
  },
)

const frameOf = (pattern: number[], seconds: number) => {
  const model = buildPreview(vanillaInput(pattern))!
  const out = new Float64Array(2 * (model.orbits.length + 2))
  sampleFrame(model, seconds, out)
  return { model, out }
}

describe('isAnimatable', () => {
  it('takes a solo pattern in any notation', async () => {
    for (const p of ['531', '501', '9120', '(4,4)', '(6x,4)*', '[43]23', '(4,[22])']) {
      expect(isAnimatable(await fetchSiteswapInfo(p)), p).toBe(true)
    }
  })

  it('rejects what the animator does not draw yet', async () => {
    for (const p of ['<3p|3p>', '54']) {
      expect(isAnimatable(await fetchSiteswapInfo(p)), p).toBe(false)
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
    const heights = [...pattern].map((c) => parseInt(c, 36))
    const ladder = await fetchLadder(pattern, 'full')
    const input = vanillaInput(heights)
    expect(input.period).toBe(ladder.period)
    expect(input.fullPeriod).toBe(ladder.full_period)
    expect(input.throws).toEqual(ladder.throws.map((t) => ({ ...t, index: t.index ?? 0 })))
  })
})

describe('previews of sync and multiplex patterns', () => {
  it('draws one ball per prop', async () => {
    for (const [pattern, props] of [
      ['(4,4)', 4],
      ['(4,2x)(2x,4)', 3],
      ['[43]23', 4],
      ['(4,[22])', 4],
    ] as const) {
      const model = (await fetchPreview(pattern))!
      expect(model.orbits, pattern).toHaveLength(props)
      const { x, size } = model.view
      const out = new Float64Array(2 * (model.orbits.length + 2))
      for (let t = 0; t < 6; t += 0.05) {
        sampleFrame(model, t, out)
        for (let i = 0; i < out.length; i += 2) {
          const margin = HAND_HALF_WIDTH * model.ballR - 1e-6
          expect(out[i], pattern).toBeGreaterThanOrEqual(x + margin)
          expect(out[i], pattern).toBeLessThanOrEqual(x + size - margin)
        }
      }
    }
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

  it("moves as the trick's own rules say, as the 3D animator does", () => {
    // The 5 ball half shower's 7s (hand 0's, on even beats) are reverse
    // throws: thrown from outside, where the cascade catches.
    const halfShower = {
      ...ANIMATOR_DEFAULTS,
      rules: [{ select: { height: 7 }, mods: [{ id: 'outside' }] }],
    }
    const throwX = (motion: PreviewMotion) => {
      const { sim, tempo } = buildPreview(vanillaInput([7, 3]), motion)!
      return sampleTrack(sim.handSegs[0], 2 * Math.ceil(sim.loop.start / 2), 1 / tempo)[0]
    }
    expect(throwX(ANIMATOR_DEFAULTS)).toBeLessThan(15)
    expect(throwX(halfShower)).toBeGreaterThan(25)
  })

  it("draws the pattern at the juggler's scale beside a figure, the balls clear of each other", () => {
    for (const pattern of [[3], [5, 3, 1], [7, 3], [7, 4, 4]]) {
      const model = buildPreview(vanillaInput(pattern), ANIMATOR_DEFAULTS, true)!
      expect(model.spread).toBe(1)
      const n = model.orbits.length
      const out = new Float64Array(2 * (n + 2))
      for (let s = 0; s < 4; s += 0.01) {
        sampleFrame(model, s, out)
        for (let a = 0; a < n; a++) {
          for (let b = a + 1; b < n; b++) {
            const d = Math.hypot(out[2 * a] - out[2 * b], out[2 * a + 1] - out[2 * b + 1])
            expect(d, `${pattern}`).toBeGreaterThanOrEqual(2 * model.ballR)
          }
        }
      }
    }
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

describe('sampleSpins', () => {
  // the most any club has turned at some moment of a loop, in whole turns
  const mostTurns = (spin?: Spin) => {
    const model = buildPreview(vanillaInput([3]))!
    const out = new Float64Array(model.orbits.length)
    let most = 0
    for (let t = 0; t < 3; t += 0.01) {
      sampleSpins(model, t, out, undefined, spin)
      for (const angle of out) if (Math.abs(angle) > Math.abs(most)) most = angle
    }
    return most / (2 * Math.PI)
  }

  it('turns the clubs as the trick says, a single on a 3 by default', () => {
    expect(mostTurns()).toBeCloseTo(1, 1)
    expect(mostTurns({ orient: '+z', axis: 'x', turns: 2 })).toBeCloseTo(2, 1)
    expect(mostTurns({ orient: '+z', axis: 'x', turns: 1, reverse: true })).toBeCloseTo(-1, 1)
    expect(mostTurns({ orient: '+z' })).toBe(0)
  })
})

describe('previewQueries', () => {
  const fetchModel = (pattern: string) => previewQueries.model(pattern).queryFn!({} as never)

  it('builds the parsed pattern', async () => {
    expect((await fetchModel('441'))!.orbits).toHaveLength(3)
  })

  it('is null for a pattern it cannot draw', async () => {
    expect(await fetchModel('<3p|3p>')).toBeNull()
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

describe('a start', () => {
  // right hand, left hand: what the engine's direct starts say each holds
  it.each([
    ['561', [3, 1]],
    ['51', [1, 2]],
    ['3[33]3', [2, 2]],
    ['(4x,2)([4x4x],2x)*', [3, 1]],
  ])('of %s has the balls in the hands, then runs into the loop', async (pattern, hands) => {
    const model = (await fetchPreview(pattern))!
    const balls = model.orbits.length
    expect([0, 1].map((h) => model.waiting.filter((w) => w.hand === h).length)).toEqual(hands)
    const { loop } = model.sim
    const at = (seconds: number) => {
      const out = new Float64Array(2 * (balls + 2))
      sampleFrame(model, 0, out, startAt(model, seconds, 1))
      return out
    }
    // at rest each ball lies in its hand's pile, none on another
    const rest = at(0)
    for (let i = 0; i < balls; i++) {
      const hand = 2 * (balls + model.waiting[i].hand)
      const away = Math.hypot(rest[2 * i] - rest[hand], rest[2 * i + 1] - rest[hand + 1])
      expect(away).toBeLessThan(3.5 * model.ballR)
      for (let j = 0; j < i; j++) {
        const apart = Math.hypot(rest[2 * i] - rest[2 * j], rest[2 * i + 1] - rest[2 * j + 1])
        expect(apart).toBeGreaterThan(1.6 * model.ballR)
      }
    }
    // no ball or hand jumps on the way through the opening into the loop
    const step = 0.002
    const until = (loop.start + 4) / model.tempo + 3
    let before = rest
    let furthest = 0
    for (let s = step; s < until; s += step) {
      const now = at(s)
      now.forEach((v, i) => (furthest = Math.max(furthest, Math.abs(v - before[i]))))
      before = now
    }
    // 20 m/s, far above any throw here
    expect(furthest).toBeLessThan(2000 * step)
  })
})

describe('an entry', () => {
  // the ground state's props, right hand and left, as the first throw's hand has them
  it.each(['51', '561', '801', '600', '40', '(8,0)', '[33]33', '(4x,2)([4x4x],2x)*'])(
    'into %s is thrown from the ground state and runs into the loop',
    async (pattern) => {
      const model = (await fetchPreview(pattern, undefined, false, true))!
      const plain = (await fetchPreview(pattern))!
      const balls = model.orbits.length
      const held = [0, 1].map((h) => model.waiting.filter((w) => w.hand === h).length)
      expect(Math.abs(held[0] - held[1])).toBeLessThanOrEqual(1)
      expect(Math.min(...model.waiting.map((w) => w.until))).toBeLessThan(0)
      expect(model.sim.loop).toEqual(plain.sim.loop)
      const out = new Float64Array(2 * (balls + 2))
      const at = (seconds: number) => {
        sampleFrame(model, 0, out, startAt(model, seconds, 1))
        return Array.from(out)
      }
      const step = 0.002
      const until = (model.sim.loop.start + 24) / model.tempo + 1
      let before = at(0)
      let furthest = 0
      for (let s = step; s < until; s += step) {
        const now = at(s)
        now.forEach((v, i) => (furthest = Math.max(furthest, Math.abs(v - before[i]))))
        before = now
      }
      expect(furthest).toBeLessThan(2000 * step)
      // the loop moves the same with the entry before it
      const looped = new Float64Array(out.length)
      for (const seconds of [0, 0.7, 1.9]) {
        sampleFrame(model, seconds, out)
        sampleFrame(plain, seconds, looped)
        for (let i = 0; i < 2 * balls; i++) expect(out[i]).toBeCloseTo(looped[i], 3)
      }
    },
  )
})
