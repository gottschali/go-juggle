import { describe, expect, it } from 'vitest'
import { compileChoreo, docFromSettings, specFromChoreo } from './choreoDoc'
import { buildSim, slotBeats } from './sim'
import { CASCADE_3, CROSSING_4X, FOUNTAIN_4_3, ONE, P531 } from './testInputs'
import { flightVel, sampleArmLift, sampleTrack } from './curve'
import { BODY } from './body'
import type { Rule } from './choreoDoc'
import type { CarrySeg, ChoreoEvent, ChoreoFn, FlightSeg, Sim, SimInput } from './types'
import {
  checkBallisticResidual,
  checkContinuity,
  checkHandEqualsProp,
  checkSeamlessLoop,
} from './invariants'

// Golden-frame check pinning buildSim + sampleTrack output, so any engine
// change to this math produces a reviewed diff instead of a silent drift.
// The broader checks are invariants.test.ts and animator-presets'
// golden.test.ts and matrix.test.ts.
const cascadeChoreo: ChoreoFn = (hand): ChoreoEvent => {
  const s = hand === 0 ? 1 : -1
  return {
    thr: [s * 7, 0, 100],
    cat: [s * 33, 0, 100],
    carryVia: [[s * 22, 0, 90]],
    emptyVia: [[s * 22, 0, 108]],
  }
}

it('scoops up into the first throws even without an incoming flight', () => {
  const spec = specFromChoreo(CASCADE_3, (hand) => ({ ...cascadeChoreo(hand, 0), carryVia: [] }), 2)
  const { sim } = buildSim(CASCADE_3, { tempo: 4, dwellBeats: 1.3, spec })
  for (const hand of sim.handSegs) {
    const { t0, t1 } = hand[0]
    const z = (t: number) => sampleTrack(hand, t, 0.25)[2]
    expect(z((t0 + t1) / 2)).toBeLessThan(Math.min(z(t0), z(t1)) - 4)
  }
})

describe('buildSim + sampleTrack (531, cascade-shaped choreo)', () => {
  const { sim } = buildSim(P531, {
    dwellBeats: 1.3,
    spec: specFromChoreo(P531, cascadeChoreo, 2),
    tempo: 4,
  })

  it('samples a stable hand and ball track over one loop', () => {
    const beatDur = 1 / 4 // tempo 4 beats/sec
    const { start, len } = sim.loop
    const samples = Array.from({ length: 8 }, (_, i) => {
      const tB = start + (i / 8) * len
      return {
        tB,
        hand0: sampleTrack(sim.handSegs[0], tB, beatDur),
        ball0: sampleTrack(sim.ballSegs[0], tB, beatDur),
      }
    })
    expect(samples).toMatchSnapshot()
  })
})

describe('buildSim run for no longer than its loop', () => {
  it.each([
    ['3', CASCADE_3],
    ['531', P531],
  ])('moves %s as a longer sim does', (_, input) => {
    const opts = { dwellBeats: 1.3, spec: specFromChoreo(input, cascadeChoreo, 2), tempo: 4 }
    const { sim: long } = buildSim(input, opts)
    const { sim: short } = buildSim(input, { ...opts, minBeats: 0 })
    expect(short.loop.start).toBe(long.loop.start)
    expect(short.loop.len).toBeLessThan(long.loop.len)
    expect(checkSeamlessLoop(short, 1 / 4)).toEqual([])
    for (let t = short.loop.start; t < short.loop.start + short.loop.len; t += 0.25) {
      for (const tracks of ['ballSegs', 'handSegs'] as const) {
        short[tracks].forEach((segs, i) => {
          const there = sampleTrack(long[tracks][i], t, 1 / 4)
          sampleTrack(segs, t, 1 / 4).forEach((v, axis) => expect(v).toBeCloseTo(there[axis], 6))
        })
      }
    }
  })
})

describe('buildSim warnings', () => {
  it('flags reach-budget violations from the choreo function', () => {
    const farChoreo: ChoreoFn = (hand) => {
      const s = hand === 0 ? 1 : -1
      return { thr: [s * 100, 0, 100], cat: [s * 100, 0, 100], carryVia: [], emptyVia: [] }
    }
    const { warnings } = buildSim(CASCADE_3, {
      dwellBeats: 1.3,
      spec: specFromChoreo(CASCADE_3, farChoreo, 2),
      tempo: 4,
    })
    expect(warnings.some((w) => w.kind === 'reach')).toBe(true)
  })

  it('flags a clamped dwell when the incoming throw forces an earlier catch', () => {
    // height 1: the incoming throw's own flight duration (1 beat) is shorter
    // than the requested 1.3-beat dwell, so dwellAt clamps to inc - 0.25.
    const { warnings } = buildSim(ONE, {
      dwellBeats: 1.3,
      spec: specFromChoreo(ONE, cascadeChoreo, 2),
      tempo: 4,
    })
    expect(warnings.some((w) => w.kind === 'dwell-clamped')).toBe(true)
  })

  it('reports a clamped dwell once per beat of the pattern, not once per repeat', () => {
    const { warnings } = buildSim(ONE, {
      dwellBeats: 1.3,
      spec: specFromChoreo(ONE, cascadeChoreo, 2),
      tempo: 4,
    })
    const clamped = warnings.filter((w) => w.kind === 'dwell-clamped')
    expect(clamped.length).toBeGreaterThan(0)
    expect(clamped.length).toBeLessThanOrEqual(ONE.throws.length)
  })

  it('flags prop collisions when balls occupy the same point', () => {
    const collideChoreo: ChoreoFn = () => ({
      thr: [0, 0, 100],
      cat: [0, 0, 100],
      carryVia: [[0, 0, 100]],
      emptyVia: [[0, 0, 100]],
    })
    const { warnings } = buildSim(CASCADE_3, {
      dwellBeats: 1.3,
      spec: specFromChoreo(CASCADE_3, collideChoreo, 2),
      tempo: 4,
    })
    expect(warnings.some((w) => w.kind === 'collision')).toBe(true)
  })
})

describe('buildSim for a polyrhythm, on its finer grid', () => {
  const tempo = 4
  const { sim } = buildSim(FOUNTAIN_4_3, {
    dwellBeats: 1.3,
    spec: specFromChoreo(FOUNTAIN_4_3, cascadeChoreo, 2),
    tempo,
  })
  // three grid beats to a beat of the pattern
  const beatDur = 1 / (tempo * 3)

  it('keeps the engine invariants at the grid beat', () => {
    expect(sim.unit).toBe(3)
    expect([
      ...sim.ballSegs.flatMap((segs, i) => checkContinuity(segs, `ball ${i}`)),
      ...sim.ballSegs.flatMap((segs) => checkBallisticResidual(segs, beatDur)),
      ...checkHandEqualsProp(sim, beatDur),
      ...checkSeamlessLoop(sim, beatDur),
    ]).toEqual([])
  })

  it('times a throw by its written value, not its grid height', () => {
    // dwell is in the pattern's beats: 1.3 of them, 3.9 grid beats, so a
    // 4 (12 on the grid) flies 2.7 beats, 8.1 grid beats
    const flights = sim.ballSegs[0].filter((s) => s.kind === 'flight' && s.t0 >= sim.loop.start)
    expect(flights[0].t1 - flights[0].t0).toBeCloseTo(12 - 1.3 * 3, 6)
  })
  it('loops over whole choreography periods, counted in the pattern beats', () => {
    // a period-18 choreography is 54 grid beats, which the full period of
    // 48 grid beats does not divide: the loop takes the lcm of the two
    const longChoreo: ChoreoFn = (hand, beat) => {
      const ev = cascadeChoreo(hand, beat)
      return { ...ev, thr: [ev.thr[0] + (beat % 18), 0, 100] }
    }
    const { sim: long } = buildSim(FOUNTAIN_4_3, {
      dwellBeats: 1.3,
      spec: specFromChoreo(FOUNTAIN_4_3, longChoreo, 18),
      tempo,
    })
    expect(long.loop.len % (18 * 3)).toBe(0)
    expect(checkSeamlessLoop(long, beatDur)).toEqual([])
  })

  it('gives a flight its height in the pattern beats, which its spin comes from', () => {
    const heights = new Set(
      sim.ballSegs.flat().flatMap((s) => (s.kind === 'flight' ? [s.height] : [])),
    )
    expect([...heights].map((h) => +h.toFixed(3)).sort()).toEqual([4, 5.333])
  })

  it("asks the choreography about each hand's throws in turn, on the hand's own rhythm", () => {
    // the left hand throws every 8 grid beats, 2 2/3 of the pattern's: its
    // throws are the choreography's slots 1, 3, 5, 7, ... with none skipped
    expect([slotBeats(FOUNTAIN_4_3, 0), slotBeats(FOUNTAIN_4_3, 1)]).toEqual([6, 8])
    // a movement whose throw is at x = its slot's beat, so the spec shows which slot each throw took
    const marked: ChoreoFn = (hand, beat) => ({ ...cascadeChoreo(hand, beat), thr: [beat, 0, 100] })
    const spec = specFromChoreo(FOUNTAIN_4_3, marked, 12)
    expect(spec.events[1].slice(0, 6).map((e) => e.thr[0])).toEqual([1, 3, 5, 7, 9, 11])
  })
})

describe('buildSim for a pattern with a hand that never throws', () => {
  // 40: the right hand juggles two in a column, the left throws only 0s
  const FORTY: SimInput = {
    period: 2,
    fullPeriod: 4,
    throws: [
      { beat: 0, hand: 0, index: 0, height: 4, to: 0, prop: 0, orbit: 0 },
      { beat: 2, hand: 0, index: 0, height: 4, to: 0, prop: 1, orbit: 0 },
    ],
  }
  const { sim } = buildSim(FORTY, {
    dwellBeats: 1.3,
    spec: specFromChoreo(FORTY, cascadeChoreo, 2),
    tempo: 4,
  })

  it('rests that hand at home all along', () => {
    for (const t of [0, sim.loop.start, sim.loop.start + sim.loop.len / 2]) {
      expect(sampleTrack(sim.handSegs[1], t, 1 / 4)).toEqual(BODY.handHome[1])
    }
    expect(checkSeamlessLoop(sim, 1 / 4)).toEqual([])
  })
})

describe('buildSim takes one arm over the other where they cross', () => {
  // A Mills mess the way Juggling Lab's hands= table has it (Standard Mills
  // Mess: each beat's throw and catch, sideways from the middle), every hand
  // at one height and depth, so level forearms would go through each other.
  const MILLS: [number, number][] = [
    [-25, -2.5],
    [-25, 0],
    [-25, 2.5],
    [25, 2.5],
    [25, 0],
    [25, -2.5],
  ]
  const flat: ChoreoFn = (_hand, beat) => {
    const [thr, cat] = MILLS[((beat % 6) + 6) % 6]
    return { thr: [thr, 0, 100], cat: [cat, 0, 100], carryVia: [], emptyVia: [] }
  }
  const beatDur = 1 / 3.5
  const { sim, warnings } = buildSim(CASCADE_3, {
    dwellBeats: 1,
    spec: specFromChoreo(CASCADE_3, flat, 6),
    tempo: 3.5,
  })

  it('keeps the arms clear of each other', () => {
    expect(warnings.filter((w) => w.kind === 'arms')).toEqual([])
  })

  it('moves the props with the hands, and still loops', () => {
    expect(checkHandEqualsProp(sim, beatDur)).toEqual([])
    expect(checkSeamlessLoop(sim, beatDur)).toEqual([])
    expect(sim.ballSegs.flatMap((segs) => checkBallisticResidual(segs, beatDur))).toEqual([])
  })

  it('catches at the peak where its event says so: the prop arrives at rest', () => {
    const doc = docFromSettings(
      {
        movement: flat,
        movementPeriod: 6,
        rules: [{ select: { hand: 1 }, at: 'catch', ops: [{ op: 'peak' }] }],
      },
      CASCADE_3.fullPeriod,
    )
    const { sim: peak } = buildSim(CASCADE_3, {
      dwellBeats: 1,
      spec: compileChoreo(doc, CASCADE_3, {}),
      tempo: 3.5,
    })
    // a flight into the left hand, caught well above where it was thrown
    const intoLeft = peak.ballSegs
      .flat()
      .find(
        (f): f is FlightSeg =>
          f.kind === 'flight' && f.t0 >= peak.loop.start && f.p1[2] > f.p0[2] + 20,
      )
    expect(intoLeft).toBeDefined()
    expect(flightVel(intoLeft!, 'end', 1 / 3.5)[2]).toBeCloseTo(0, 6)
  })

  it('takes an arm under when its event says so', () => {
    const doc = docFromSettings(
      {
        movement: flat,
        movementPeriod: 6,
        rules: [{ select: { hand: 0 }, at: 'throw', ops: [{ op: 'elbow', elbow: 'under' }] }],
      },
      CASCADE_3.fullPeriod,
    )
    const { sim: under } = buildSim(CASCADE_3, {
      dwellBeats: 1,
      spec: compileChoreo(doc, CASCADE_3, {}),
      tempo: 3.5,
    })
    const { start, len } = under.loop
    let lowest = 0
    for (let t = start; t < start + len; t += 0.01) {
      const right = sampleArmLift(under.handSegs[0], t)
      expect(right).toBeLessThanOrEqual(1e-9)
      lowest = Math.min(lowest, right)
    }
    expect(lowest).toBeLessThan(-0.5)
  })

  it('takes the arm of the hand that threw last over the other', () => {
    const { start, len } = sim.loop
    const tops: boolean[] = [] // whether the right arm went over, crossing by crossing
    let before = sampleArmLift(sim.handSegs[0], start) // the loop may begin mid-crossing
    for (let t = start; t < start + len; t += 0.01) {
      const [right, left] = [0, 1].map((h) => sampleArmLift(sim.handSegs[h], t))
      expect(right).toBeCloseTo(-left, 6)
      // the lift is nothing between two crossings and grows as the next begins
      if (Math.abs(before) < 0.01 && Math.abs(right) >= 0.01) {
        // a throw a beat, the right hand's on the even beats
        expect(right > 0).toBe(Math.floor(t) % 2 === 0)
        tops.push(right > 0)
      }
      before = right
    }
    // twice a cycle of the hands' paths, the arms taking turns over
    expect(tops).toHaveLength((2 * len) / sim.pathLen)
    tops.forEach((top, i) => i > 0 && expect(top).not.toBe(tops[i - 1]))
  })

  it('leaves a pattern whose arms never cross as the choreography has it', () => {
    const { sim: cascade } = buildSim(CASCADE_3, {
      dwellBeats: 1.3,
      spec: specFromChoreo(CASCADE_3, cascadeChoreo, 2),
      tempo: 4,
    })
    expect(cascade.handSegs.flat().some((s) => s.kind === 'carry' && s.arm)).toBe(false)
  })
})

describe('buildSim parts flights that would meet in the air', () => {
  const peaks = (rules: Parameters<typeof docFromSettings>[0]['rules']) => {
    const doc = docFromSettings(
      { movement: cascadeChoreo, movementPeriod: 2, rules },
      CROSSING_4X.fullPeriod,
    )
    const spec = compileChoreo(doc, CROSSING_4X, {})
    const { sim, warnings } = buildSim(CROSSING_4X, { dwellBeats: 1.3, spec, tempo: 4 })
    const peakOf = (prop: number) => {
      const f = sim.ballSegs[prop].find((s) => s.kind === 'flight' && s.t0 >= sim.loop.start)!
      return sampleTrack(sim.ballSegs[prop], (f.t0 + f.t1) / 2, 1 / 4)
    }
    return { a: peakOf(0), b: peakOf(1), warnings }
  }

  it('one in front of the other by default', () => {
    const { a, b, warnings } = peaks([])
    expect(Math.abs(a[1] - b[1])).toBeGreaterThan(8)
    expect(a[2]).toBeCloseTo(b[2])
    expect(warnings.filter((w) => w.kind === 'collision')).toEqual([])
  })

  it('one above the other where a rule asks for it', () => {
    const { a, b, warnings } = peaks([{ select: {}, ops: [{ op: 'part', axis: 'height' }] }])
    expect(Math.abs(a[2] - b[2])).toBeGreaterThan(8)
    expect(a[1]).toBeCloseTo(b[1])
    expect(warnings.filter((w) => w.kind === 'collision')).toEqual([])
  })
})

describe('buildSim puts a point measured from what moves where that is', () => {
  const build = (rules: Parameters<typeof docFromSettings>[0]['rules']) => {
    const doc = docFromSettings(
      { movement: cascadeChoreo, movementPeriod: 2, rules },
      CASCADE_3.fullPeriod,
    )
    const spec = compileChoreo(doc, CASCADE_3, {})
    return { spec, ...buildSim(CASCADE_3, { dwellBeats: 1.3, spec, tempo: 4 }) }
  }
  const beatDur = 1 / 4
  const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

  it('a catch beside the other hand: a hand-over', () => {
    const { sim } = build([
      { select: { hand: 1 }, at: 'catch', ops: [{ op: 'place', v: [10, 0, 0], rel: 'otherHand' }] },
    ])
    const dwell = sim.handSegs[1].find(
      (s) => s.kind === 'carry' && s.t0 > sim.loop.start && s.props?.length,
    )!
    const at = sampleTrack(sim.handSegs[1], dwell.t0, beatDur)
    const other = sampleTrack(sim.handSegs[0], dwell.t0, beatDur)
    // 10 cm out from it on the left hand's side, give or take what the
    // moved catch changes in the right hand's way
    expect(dist(at, [other[0] - 10, other[1], other[2]])).toBeLessThan(3)
  })

  it('a circle round the prop it has thrown, at the moments its anchors say', () => {
    const r = 15
    const { sim, spec } = build([
      {
        select: { hand: 0 },
        at: 'empty@0',
        ops: [{ op: 'circle', radius: r, turn: 'outward', round: 'prop' }],
      },
    ])
    const e = spec.events[0][0]
    expect(e.relative?.length).toBe(e.emptyVia.length)
    const empty = sim.handSegs[0].find(
      (s) => s.kind === 'carry' && s.t0 > sim.loop.start && !s.props?.length,
    )!
    expect(empty.kind === 'carry' && empty.times).toEqual([0, ...e.emptyT!, 1])
    // the prop it threw at the empty way's start
    const thrownAt = (t: number) =>
      sim.ballSegs.findIndex((segs) =>
        segs.some((g) => g.kind === 'flight' && g.t0 === empty.t0 && t > g.t0 && t < g.t1),
      )
    for (const t of e.emptyT!) {
      const time = empty.t0 + t * (empty.t1 - empty.t0)
      const prop = thrownAt(time)
      expect(prop).toBeGreaterThanOrEqual(0)
      const hand = sampleTrack(sim.handSegs[0], time, beatDur)
      expect(dist(hand, sampleTrack(sim.ballSegs[prop], time, beatDur))).toBeCloseTo(r, 0)
    }
  })
})

describe('buildSim times a way by its via points', () => {
  // a cascade whose empty way passes a point high out to the side
  const via =
    (emptyT?: number[]): ChoreoFn =>
    (hand) => {
      const s = hand === 0 ? 1 : -1
      return {
        thr: [s * 7, 0, 100],
        cat: [s * 33, 0, 100],
        carryVia: [],
        emptyVia: [[s * 40, 0, 140]],
        ...(emptyT && { emptyT }),
      }
    }
  const build = (fn: ChoreoFn) =>
    buildSim(CASCADE_3, {
      dwellBeats: 1,
      spec: compileChoreo(
        docFromSettings({ movement: fn, movementPeriod: 2 }, CASCADE_3.fullPeriod),
        CASCADE_3,
        {},
      ),
      tempo: 4,
    }).sim
  const emptyWay = (sim: Sim) =>
    sim.handSegs[0].find(
      (g): g is CarrySeg => g.kind === 'carry' && !g.props?.length && g.t0 >= sim.loop.start,
    )!

  it.each([0.25, 0.75])('passes the point at %s of its way', (t) => {
    const sim = build(via([t]))
    const seg = emptyWay(sim)
    const at = sampleTrack(sim.handSegs[0], seg.t0 + t * (seg.t1 - seg.t0), 1 / 4)
    expect(at[0]).toBeCloseTo(40, 0)
    expect(at[2]).toBeCloseTo(140, 0)
  })

  it('times the point by its spacing where the movement gives no time', () => {
    const sim = build(via())
    const seg = emptyWay(sim)
    expect(seg.times).toHaveLength(3)
    // further from the throw (52 cm) than from the catch (41 cm): the square roots' share
    expect(seg.times![1]).toBeCloseTo(Math.sqrt(51.9) / (Math.sqrt(51.9) + Math.sqrt(40.6)), 2)
  })
})

describe('buildSim switches the arm on top of crossed arms where the events ask', () => {
  // a cascade with the arms crossed all along: each hand on the other side
  const crossedChoreo: ChoreoFn = (hand): ChoreoEvent => {
    const s = hand === 0 ? -1 : 1
    return {
      thr: [s * 7, 0, 100],
      cat: [s * 25, 0, 100],
      carryVia: [[s * 18, 0, 92]],
      emptyVia: [[s * 18, 0, 106]],
    }
  }
  const build = (rules: Parameters<typeof docFromSettings>[0]['rules']) => {
    const doc = docFromSettings(
      { movement: crossedChoreo, movementPeriod: 2, rules },
      CASCADE_3.fullPeriod,
    )
    return buildSim(CASCADE_3, {
      dwellBeats: 1.3,
      spec: compileChoreo(doc, CASCADE_3, {}),
      tempo: 4,
    }).sim
  }

  it('keeps one arm on top while they stay crossed, by default', () => {
    const sim = build([])
    const lifts = [0, 0.5, 1, 1.5].map((d) => sampleArmLift(sim.handSegs[0], sim.loop.start + d))
    expect(lifts.every((l) => Math.sign(l) === Math.sign(lifts[0]))).toBe(true)
  })

  it('uncrosses for a moment to switch, rather than passing the arms through each other', () => {
    const sim = build([{ select: {}, ops: [{ op: 'elbow', elbow: 'throwing' }] }])
    const beatDur = 1 / 4
    let switches = 0
    for (let t = sim.loop.start; t < sim.loop.start + 4; t += 0.02) {
      const [a, b] = [sampleArmLift(sim.handSegs[0], t), sampleArmLift(sim.handSegs[0], t + 0.02)]
      if (a * b >= 0) continue
      switches++
      // each hand back on its own side as the arm on top changes
      expect(sampleTrack(sim.handSegs[0], t, beatDur)[0]).toBeGreaterThan(0)
      expect(sampleTrack(sim.handSegs[1], t, beatDur)[0]).toBeLessThan(0)
    }
    expect(switches).toBeGreaterThan(0)
  })

  it('puts the other arm on top at a switch, and keeps it there until the next', () => {
    // one switch a cycle, at the right hand's throw on beat 2 of 6
    const one = build([
      { select: { hand: 0, event: { cycle: 6, i: 2 } }, ops: [{ op: 'elbow', elbow: 'switch' }] },
    ])
    // the other arm is on top at a cycle's end: the loop is a whole number of two cycles
    expect(one.loop.len % 12).toBe(0)
    // the right hand's switch throws, from the loop's start
    const at = (k: number) => one.loop.start + 2 + k * 6
    const sign = (t: number) => Math.sign(sampleArmLift(one.handSegs[0], t))
    // the arm on top where the arms come close (elsewhere neither lifts), from t0 to t1
    const tops = (t0: number, t1: number) => {
      const seen = new Set<number>()
      for (let t = t0; t < t1; t += 0.05) if (sign(t) !== 0) seen.add(sign(t))
      return [...seen]
    }
    const before = tops(one.loop.start, at(0) - 1)
    expect(before).toHaveLength(1)
    // from a beat after the switch to just before the next, the other arm
    expect(tops(at(0) + 1, at(1) - 1)).toEqual([-before[0]])
    // a cycle on, it switches back
    expect(tops(at(1) + 1, at(2) - 1)).toEqual(before)
  })

  it('keeps the loop at one cycle where the switches come in pairs', () => {
    const two = build([
      { select: { hand: 0, event: { cycle: 6, i: 2 } }, ops: [{ op: 'elbow', elbow: 'switch' }] },
      { select: { hand: 1, event: { cycle: 6, i: 5 } }, ops: [{ op: 'elbow', elbow: 'switch' }] },
    ])
    expect(two.loop.len % 12).toBe(6)
  })

  it('the thrower above and the catcher below, switching at each throw', () => {
    const sim = build([{ select: {}, ops: [{ op: 'elbow', elbow: 'throwing' }] }])
    // the right hand throws on even beats, the left on odd ones
    for (const beat of [0, 1, 2, 3].map((d) => sim.loop.start + d)) {
      const thrower = beat % 2 === 0 ? 0 : 1
      expect(sampleArmLift(sim.handSegs[thrower], beat)).toBeGreaterThan(0.5)
      expect(sampleArmLift(sim.handSegs[1 - thrower], beat)).toBeLessThan(-0.3)
    }
  })
})

describe('buildSim holds an event as long as its own dwell says', () => {
  // 531: the right hand throws the 5 on beat 0 of 6, the 1 on 2, the 3 on 4
  const simWith = (rules: Rule[]) =>
    buildSim(P531, {
      dwellBeats: 1,
      spec: compileChoreo(
        docFromSettings({ movement: cascadeChoreo, movementPeriod: 2, rules }, P531.fullPeriod),
        P531,
        {},
      ),
      tempo: 4,
    })
  // each hold of the right hand that ends with its throw on a beat of the pattern, by that beat
  const holds = (sim: Sim) =>
    new Map(
      sim.handSegs[0]
        .filter((g) => g.kind === 'carry' && (g.props?.length ?? 0) > 0)
        .map((g) => [g.t1 % P531.fullPeriod, g.t1 - g.t0]),
    )

  it('catches that long before the throw, the other events as the animation has it', () => {
    // the 3 on beat 4 catches the 3 thrown on beat 1, which leaves it up to 2.75 beats
    const { sim } = simWith([
      { select: { hand: 0, event: { cycle: 6, i: 4 } }, ops: [{ op: 'dwell', beats: 1.5 }] },
    ])
    const h = holds(sim)
    expect(h.get(4)).toBeCloseTo(1.5, 6)
    expect(h.get(2)).toBeCloseTo(1, 6)
  })

  it('is kept a quarter beat short of what the landing throw leaves, with a warning', () => {
    // the 5 on beat 0 catches the 1 thrown on beat 5: at most 0.75 beats
    const { sim, warnings } = simWith([
      { select: { hand: 0, event: { cycle: 6, i: 0 } }, ops: [{ op: 'dwell', beats: 1.5 }] },
    ])
    expect(holds(sim).get(0)).toBeCloseTo(0.75, 6)
    expect(warnings.some((w) => w.kind === 'dwell-clamped' && w.detail?.includes('1.50'))).toBe(
      true,
    )
  })
})
