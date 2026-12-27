import { PROP_SPINS, qRotate, sampleTrack, type Spin } from '@gojuggle/animator-core'
import { describe, expect, it, vi } from 'vitest'
import { answerBuild, buildPreview, vanillaInput, type BuildRequest } from './buildPreview'
import {
  fetchPreview,
  isAnimatable,
  loopSeconds,
  previewQueries,
  sampleFrame,
  sampleTurns,
  startAt,
  type TurningProp,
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

describe('sampleTurns', () => {
  // the ways a pattern's first club (or a ring's face) points at times of its loop
  const pointing = (heights: number[], spin?: Spin, prop: TurningProp = 'club') => {
    const model = buildPreview(vanillaInput(heights))!
    const at = (seconds: number) =>
      qRotate(sampleTurns(model, prop, seconds, undefined, spin)[0], [0, 0, 1])
    return { at, loop: loopSeconds(model) }
  }
  // how many whole turns the club makes in the first `seconds`, in the plane of two axes
  const turns = (heights: number[], spin: Spin | undefined, [a, b]: [number, number]) => {
    const { at } = pointing(heights, spin)
    let sum = 0
    let last = at(0)
    for (let t = 0.002; t < 1.5; t += 0.002) {
      const v = at(t)
      sum += Math.atan2(last[a] * v[b] - last[b] * v[a], last[a] * v[a] + last[b] * v[b])
      last = v
    }
    return sum / (2 * Math.PI)
  }

  it('turns the clubs as the trick says, a single on a 3 by default', () => {
    // a 3 a beat at 4 a second: two throws in a second and a half
    const forwardToUp: [number, number] = [1, 2]
    expect(turns([3], undefined, forwardToUp)).toBeCloseTo(2, 1)
    expect(turns([3], { orient: '+z', axis: 'x', turns: 2 }, forwardToUp)).toBeCloseTo(4, 1)
    expect(turns([3], { orient: '+z', axis: 'x', reverse: true }, forwardToUp)).toBeCloseTo(-2, 1)
    expect(turns([3], { orient: '+z', axis: 'x', turns: 0.5 }, forwardToUp)).toBeCloseTo(1, 1)
    expect(turns([3], { orient: '+z' }, forwardToUp)).toBeCloseTo(0)
  })

  it('turns a flat front across the view, not as a flat', () => {
    const flatFront = PROP_SPINS.club.flatFront
    const { at } = pointing([4], flatFront)
    for (let t = 0; t < 3; t += 0.05) expect(at(t)[1]).toBeCloseTo(0)
    expect(Math.abs(turns([4], flatFront, [0, 2]))).toBeGreaterThan(1)
  })

  it('turns a ring as its trick says, not only face to the side', () => {
    const faces = (spin?: Spin) => {
      const { at, loop } = pointing([3], spin, 'ring')
      return Array.from({ length: 60 }, (_, k) => at((k / 60) * loop))
    }
    // thrown plainly, the face stays to the side
    for (const [x] of faces()) expect(Math.abs(x)).toBeCloseTo(1)
    // a pancake lies flat in the hand and turns right over
    const up = faces(PROP_SPINS.ring.pancake).map(([, , z]) => z)
    expect(Math.max(...up)).toBeGreaterThan(0.95)
    expect(Math.min(...up)).toBeLessThan(-0.95)
    // a flat front keeps its face to the front
    for (const [, y] of faces(PROP_SPINS.ring.flatFront)) expect(Math.abs(y)).toBeCloseTo(1)
  })

  it.each([
    ['halfs, an odd number of them in a loop', { orient: '+z', axis: 'x', turns: 0.5 }, [5, 1]],
    ['flat fronts across', PROP_SPINS.club.flatFront, [3]],
    ['helicopters across', PROP_SPINS.club.helicopter, [3]],
  ] as [string, Spin, number[]][])('never jumps: %s', (_name, spin, heights) => {
    const { at, loop } = pointing(heights, spin)
    let last = at(-1)
    let least = 1
    for (let t = -1; t < 2 * loop + 1; t += 0.01) {
      const v = at(t)
      least = Math.min(least, v[0] * last[0] + v[1] * last[1] + v[2] * last[2])
      last = v
    }
    expect(least).toBeGreaterThan(0.8)
  })

  it('holds a club ready for its first throw before a start has thrown it', () => {
    const model = buildPreview(vanillaInput([3]))!
    const spin: Spin = { orient: '+z', axis: 'x', turns: 1.5 }
    const clubsAt = (beat: number) =>
      sampleTurns(model, 'club', 0, { wait: 0, beat }, spin).flatMap((q) => qRotate(q, [0, 0, 1]))
    const waiting = clubsAt(startAt(model, 0, 1).beat)
    model.waiting.forEach(({ until }, i) => {
      const thrown = clubsAt(until).slice(3 * i, 3 * i + 3)
      thrown.forEach((v, a) => expect(waiting[3 * i + a]).toBeCloseTo(v))
    })
    // the start runs into the loop without a jump
    const { start } = model.sim.loop
    const before = clubsAt(start - 1e-6)
    clubsAt(start).forEach((v, k) => expect(v).toBeCloseTo(before[k], 3))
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
