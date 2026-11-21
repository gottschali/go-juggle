import { describe, expect, it } from 'vitest'
import { buildSim, MULTIPLEX_SPREAD_CM, throwKey, type ThrowStyles } from './sim'
import { sampleHandPose, sampleSeg } from './curve'
import { HAND_POSES } from './pose'
import { MULTIPLEX_34_1 } from './testInputs'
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
    choreo,
    choreoPeriod: 2,
    tempo: 4,
    styles,
  })
  const seg = sim.handSegs[0].find(
    (s): s is CarrySeg => s.kind === 'carry' && s.t1 === sim.loop.start && !!s.props?.length,
  )!
  return { props: seg.props!, offsets: seg.offsets! }
}

describe('multiplex styles', () => {
  it('parts the props at the peak and brings them together again at the ends', () => {
    const { sim } = buildSim(MULTIPLEX_34_1, {
      dwellBeats: 1.3,
      choreo,
      choreoPeriod: 2,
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
    expect(Math.abs(f3.bow![0] - f4.bow![0])).toBeCloseTo(MULTIPLEX_SPREAD_CM)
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

  it('puts them side by side when asked', () => {
    const { props, offsets } = held({ multiplex: 'side' })
    const [three, four] = [offsets[props.indexOf(0)], offsets[props.indexOf(1)]]
    expect(three[2]).toBe(0)
    expect(four[2]).toBe(0)
    expect(three[0]).not.toBe(four[0])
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
    buildSim(MULTIPLEX_34_1, { dwellBeats: 1.3, choreo, choreoPeriod: 2, tempo: 4, styles }).sim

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
