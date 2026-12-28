import { describe, expect, it } from 'vitest'
import { specFromChoreo } from './choreoDoc'
import {
  buildSim,
  INVERTED_HEIGHT_CM,
  MULTIPLEX_LIFT_CM,
  MULTIPLEX_SPACING_CM,
  MULTIPLEX_SPREAD_CM,
  throwKey,
  type ThrowStyles,
} from './sim'
import { checkContinuity, checkHandEqualsProp } from './invariants'
import { sampleHandPose, sampleSeg } from './curve'
import { HAND_POSES } from './pose'
import { input, LISA, MULTIPLEX_34_1, SPLIT_32, type Row } from './testInputs'
import type { CarrySeg, ChoreoEvent, ChoreoFn } from './index'

const choreo: ChoreoFn = (hand): ChoreoEvent => {
  const s = hand === 0 ? 1 : -1
  return {
    thr: [s * 7, 0, 100],
    cat: [s * 33, 0, 100],
    carryVia: [[s * 22, 0, 90]],
    emptyVia: [[s * 22, 0, 108]],
  }
}

/** The offsets of the props the right hand holds when it throws the 3 and the 4 together. */
function held(styles?: ThrowStyles) {
  const { sim } = buildSim(MULTIPLEX_34_1, {
    dwellBeats: 1.3,
    spec: specFromChoreo(MULTIPLEX_34_1, choreo, 2, styles),
    tempo: 4,
  })
  const seg = sim.handSegs[0].find(
    (s): s is CarrySeg => s.kind === 'carry' && s.t1 === sim.loop.start && !!s.props?.length,
  )!
  return { props: seg.props!, offsets: seg.offsetsTo ?? seg.offsets!, caught: seg.offsets! }
}

describe('multiplex styles', () => {
  it('keeps stacked props to one line, their peaks one above the other', () => {
    const { sim } = buildSim(MULTIPLEX_34_1, {
      dwellBeats: 1.3,
      spec: specFromChoreo(MULTIPLEX_34_1, choreo, 2),
      tempo: 4,
    })
    const flights = sim.ballSegs.flat().filter((s) => s.kind === 'flight')
    expect(flights.some((f) => f.bow)).toBe(false)
  })

  it('parts side-by-side props at the peak and brings them together again at the ends', () => {
    const { sim } = buildSim(MULTIPLEX_34_1, {
      dwellBeats: 1.3,
      spec: specFromChoreo(MULTIPLEX_34_1, choreo, 2, { multiplex: 'side' }),
      tempo: 4,
    })
    const at = (prop: number, u: number) => {
      const f = sim.ballSegs[prop].find((s) => s.kind === 'flight' && s.t0 === sim.loop.start)!
      return sampleSeg(f, f.t0 + u * (f.t1 - f.t0), 1 / 4)
    }
    const apart = (u: number) => Math.abs(at(0, u)[0] - at(1, u)[0])
    // the 3 and the 4 fly for different times, so compare the lean on its own
    const f3 = sim.ballSegs[0].find((s) => s.kind === 'flight')!
    const f4 = sim.ballSegs[1].find((s) => s.kind === 'flight')!
    // the 3 crosses and leans out; the 4, back to its own hand, goes straight up
    expect(Math.abs(f3.bow![0])).toBeCloseTo(MULTIPLEX_SPREAD_CM / 2)
    expect(f4.bow).toBeUndefined()
    expect(apart(0.5)).toBeGreaterThan(MULTIPLEX_SPREAD_CM / 2)
  })

  it('stacks a multiplex by default, the highest throw on top', () => {
    const { props, offsets } = held()
    const [three, four] = [offsets[props.indexOf(0)], offsets[props.indexOf(1)]]
    expect(three[0]).toBe(0)
    expect(four[0]).toBe(0)
    expect(four[2]).toBeGreaterThan(three[2])
    expect(four[2] + three[2]).toBeCloseTo(0)
  })

  it('has stacked props lie one behind the other in the palm until it throws them', () => {
    const { props, caught } = held()
    const [three, four] = [caught[props.indexOf(0)], caught[props.indexOf(1)]]
    // the one thrown on top in front, and only a little higher
    expect(four[1] - three[1]).toBeGreaterThan(MULTIPLEX_SPACING_CM)
    expect(four[2] - three[2]).toBeGreaterThan(0)
    expect(four[2] - three[2]).toBeLessThan(MULTIPLEX_SPACING_CM)
  })

  /** Both hands throwing stacks of `n` 4s straight up ([44], [4444]). */
  const stack = (n: number) => {
    const throws = [0, 1, 2, 3].flatMap((beat) =>
      Array.from({ length: n }, (_, index): Row => [
        beat,
        beat % 2,
        index,
        4,
        beat % 2,
        beat * n + index,
        0,
      ]),
    )
    const pattern = input(1, 4, throws)
    return buildSim(pattern, {
      dwellBeats: 1,
      spec: specFromChoreo(pattern, choreo, 2),
      tempo: 4,
    })
  }

  it('parts stacked props of one height a little at their peak', () => {
    const { sim, warnings } = stack(2)
    const [low, high] = [1, 0].map((prop) => {
      const f = sim.ballSegs[prop].find((s) => s.kind === 'flight' && s.t0 >= sim.loop.start)!
      return (u: number) => sampleSeg(f, f.t0 + u * (f.t1 - f.t0), 1 / 4)[2]
    })
    expect(high(0) - low(0)).toBeCloseTo(MULTIPLEX_SPACING_CM)
    expect(high(0.5) - low(0.5)).toBeGreaterThan(MULTIPLEX_LIFT_CM + 4)
    expect(warnings.filter((w) => w.kind === 'collision')).toEqual([])
  })

  it('holds four props round the palm and stacks them up from the hand', () => {
    const { sim, warnings } = stack(4)
    const seg = sim.handSegs[0].find(
      (s): s is CarrySeg => s.kind === 'carry' && s.t0 > sim.loop.start && s.props?.length === 4,
    )!
    for (const [x, y] of seg.offsets!) expect(Math.hypot(x, y)).toBeLessThan(MULTIPLEX_SPACING_CM)
    expect(Math.min(...seg.offsetsTo!.map((o) => o[2]))).toBeCloseTo(-MULTIPLEX_SPACING_CM / 2)
    expect(warnings.filter((w) => w.kind === 'collision')).toEqual([])
  })

  it('puts them side by side when asked', () => {
    const { props, offsets } = held({ multiplex: 'side' })
    const [three, four] = [offsets[props.indexOf(0)], offsets[props.indexOf(1)]]
    expect(three[2]).toBe(0)
    expect(four[2]).toBe(0)
    expect(three[0]).not.toBe(four[0])
  })

  it('holds the crossing prop of a split multiplex nearer the middle, in either hand', () => {
    const { sim, warnings } = buildSim(SPLIT_32, {
      dwellBeats: 1.3,
      spec: specFromChoreo(SPLIT_32, choreo, 2, { multiplex: 'side' }),
      tempo: 4,
    })
    for (const hand of [0, 1]) {
      const seg = sim.handSegs[hand].find(
        (s): s is CarrySeg => s.kind === 'carry' && s.props?.length === 2,
      )!
      const out = hand === 0 ? 1 : -1
      // the first prop held is the one thrown with the 3, which crosses
      const [three, two] = seg.offsets!.map((o) => o[0] * out)
      expect(three).toBeLessThan(two)
    }
    // so the 3 does not cross over the 2 thrown beside it
    expect(warnings.filter((w) => w.kind === 'collision')).toEqual([])
  })

  it('holds a crossing prop nearer the middle than one of the same height staying', () => {
    const { sim, warnings } = buildSim(LISA, {
      dwellBeats: 1.3,
      spec: specFromChoreo(LISA, choreo, 2, { multiplex: 'side' }),
      tempo: 4,
    })
    for (const hand of [0, 1]) {
      const seg = sim.handSegs[hand].find(
        (s): s is CarrySeg =>
          s.kind === 'carry' && s.t1 > sim.loop.start && s.props?.length === 2 && !s.offsetsTo,
      )!
      const out = hand === 0 ? 1 : -1
      const thrown = seg.props!.map((p) =>
        LISA.throws.find(
          (t) => t.prop === p && t.hand === hand && t.beat === seg.t1 % LISA.fullPeriod,
        )!,
      )
      const crossing = thrown.findIndex((t) => t.to !== hand)
      const xs = seg.offsets!.map((o) => o[0] * out)
      expect(xs[crossing]).toBeLessThan(xs[1 - crossing])
    }
    expect(warnings.filter((w) => w.kind === 'collision')).toEqual([])
  })

  it('styles a throw of its own', () => {
    const key = throwKey({ beat: 0, index: 1 }, MULTIPLEX_34_1.fullPeriod)
    const { props, offsets } = held({
      multiplex: 'stacked',
      overrides: { [key]: { multiplex: 'side' } },
    })
    expect(offsets[props.indexOf(1)][2]).toBe(0)
    expect(offsets[props.indexOf(1)][0]).not.toBe(0)
    expect(offsets[props.indexOf(0)][0]).toBe(0)
  })
})

describe('hand styles', () => {
  const sim = (styles?: ThrowStyles) =>
    buildSim(MULTIPLEX_34_1, {
      dwellBeats: 1.3,
      spec: specFromChoreo(MULTIPLEX_34_1, choreo, 2, styles),
      tempo: 4,
    }).sim

  it('keeps the forearm in the usual turn by default, the fingers closing on what it holds', () => {
    const s = sim()
    for (const seg of s.handSegs[0]) {
      if (seg.kind !== 'carry') continue
      for (const u of [0, 0.5, 1]) {
        const pose = sampleHandPose(s.handSegs[0], seg.t0 + u * (seg.t1 - seg.t0))
        expect(pose.twist).toBe(0)
        // empty-handed, the fingers are open; round a prop at the middle of the hold they close
        if (!seg.props?.length) expect(pose.curl).toBe(0)
      }
    }
    const hold = s.handSegs[0].find(
      (x): x is CarrySeg => x.kind === 'carry' && !!x.props?.length && x.t1 > s.loop.start,
    )!
    expect(sampleHandPose(s.handSegs[0], (hold.t0 + hold.t1) / 2).curl).toBeGreaterThan(0.3)
  })

  it('has the hand in the style of the catch when it catches, and of the throw when it throws', () => {
    const s = sim({ catch: 'claw', throw: 'penguin' })
    const carry = s.handSegs[0].find(
      (x): x is CarrySeg => x.kind === 'carry' && !!x.props?.length && x.t1 > s.loop.start,
    )!
    expect(sampleHandPose(s.handSegs[0], carry.t0)).toEqual(HAND_POSES.claw)
    expect(sampleHandPose(s.handSegs[0], carry.t1)).toEqual(HAND_POSES.penguin)
    const mid = sampleHandPose(s.handSegs[0], (carry.t0 + carry.t1) / 2)
    expect(mid.twist).toBeGreaterThan(HAND_POSES.claw.twist)
    expect(mid.twist).toBeLessThan(HAND_POSES.penguin.twist)
  })

  it('styles the catch of a throw of its own', () => {
    const key = throwKey({ beat: 1, index: 0 }, MULTIPLEX_34_1.fullPeriod)
    const s = sim({ overrides: { [key]: { catch: 'claw' } } })
    const left = s.handSegs[1].find(
      (x): x is CarrySeg => x.kind === 'carry' && !!x.props?.length && x.t1 > s.loop.start,
    )!
    expect(left.pose!.from).toEqual(HAND_POSES.claw)
    expect(s.handSegs[0].every((x) => x.kind !== 'carry' || x.pose!.from.twist === 0)).toBe(true)
  })

  it('brings a claw catch down from above, to the same catch point', () => {
    const emptyBefore = (s: ReturnType<typeof sim>) =>
      s.handSegs[0].find(
        (x): x is CarrySeg => x.kind === 'carry' && !x.props?.length && x.t1 > s.loop.start,
      )!
    const normal = sim()
    const claw = sim({ catch: 'claw' })
    const [a, b] = [emptyBefore(normal), emptyBefore(claw)]
    expect(b.pts.length).toBe(a.pts.length + 1)
    // it ends where a normal return does ...
    expect(b.pts[b.pts.length - 1]).toEqual(a.pts[a.pts.length - 1])
    // ... after passing over it, higher than the normal path ever gets there
    const apex = b.pts[b.pts.length - 2]
    expect(apex[2]).toBeGreaterThan(b.pts[b.pts.length - 1][2] + 5)
  })
})

describe('inverted throws and catches', () => {
  const run = (styles?: ThrowStyles) =>
    buildSim(MULTIPLEX_34_1, {
      dwellBeats: 1.3,
      spec: specFromChoreo(MULTIPLEX_34_1, choreo, 2, styles),
      tempo: 4,
    }).sim
  const holdOf = (s: ReturnType<typeof run>) =>
    s.handSegs[0].find(
      (x): x is CarrySeg => x.kind === 'carry' && !!x.props?.length && x.t1 > s.loop.start,
    )!

  it('makes an inverted throw and catch at shoulder height, and the others where they were', () => {
    const normal = holdOf(run())
    const inverted = holdOf(run({ throw: 'inverted', catch: 'inverted' }))
    expect(inverted.pts[0][2]).toBeGreaterThanOrEqual(INVERTED_HEIGHT_CM)
    expect(inverted.pts[inverted.pts.length - 1][2]).toBeGreaterThanOrEqual(INVERTED_HEIGHT_CM)
    expect(normal.pts[0][2]).toBeLessThan(INVERTED_HEIGHT_CM)
    // only the throw inverted: the catch stays and the hold lifts the prop between
    const lift = holdOf(run({ throw: 'inverted' }))
    expect(lift.pts[0]).toEqual(normal.pts[0])
    expect(lift.pts[lift.pts.length - 1][2]).toBeGreaterThanOrEqual(INVERTED_HEIGHT_CM)
  })

  it('keeps the hand with the prop it holds', () => {
    const s = run({
      overrides: {
        [throwKey({ beat: 1, index: 0 }, MULTIPLEX_34_1.fullPeriod)]: {
          throw: 'inverted',
          catch: 'inverted',
        },
      },
    })
    expect(checkHandEqualsProp(s, 1 / 4)).toEqual([])
    expect([
      ...s.ballSegs.flatMap((segs, i) => checkContinuity(segs, `ball${i}`)),
      ...checkContinuity(s.handSegs[0], 'hand0'),
      ...checkContinuity(s.handSegs[1], 'hand1'),
    ]).toEqual([])
  })

  it('turns the hand to face the middle at an inverted catch', () => {
    const s = run({ catch: 'inverted' })
    expect(sampleHandPose(s.handSegs[0], holdOf(s).t0).twist).toBe(HAND_POSES.inverted.twist)
  })
})
