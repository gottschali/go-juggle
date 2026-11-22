import { BODY } from './body'
import { gcd, lcm } from './math'
import { HAND_GRIP, HAND_POSES, type HandStyle } from './pose'
import { checkPropCollision, checkReachBudget, type Violation } from './invariants'
import type { Ball, CarrySeg, ChoreoFn, Segment, Sim, SimInput, SimThrow, Vec3 } from './types'

/**
 * The dwell the animator supports, in beats: how long a hand holds a ball
 * before throwing it. A hand throws every second beat, so a dwell above 1 is
 * normal (Juggling Lab's default is 1.3) and just under 2 keeps the hand full
 * almost all the time; `max` leaves it a moment empty between a throw and
 * the next catch. Shorter dwells make the hand swing the ball through its
 * carry faster: from 0.2 beats on some presets exceed the hand-speed budget
 * (see animator-presets' matrix.test.ts, which sweeps this range), so `min`
 * keeps a margin above that.
 */
export const DWELL_BEATS = { min: 0.4, max: 1.9 } as const

export interface BuildSimResult {
  sim: Sim
  warnings: Violation[]
}

/**
 * How far apart (cm) the props held by one hand at once sit, so a multiplex
 * shows as several props rather than one: a little more than a prop's width
 * (invariants.ts' COLLISION_DIST_CM), centred on the hand.
 */
export const MULTIPLEX_SPACING_CM = 9

/**
 * How far (cm) the props of a multiplex fan out at the peak of their
 * flights: they are thrown at slightly different angles, so they part in
 * the air and come together again to be caught.
 */
export const MULTIPLEX_SPREAD_CM = 14

/**
 * How a throw of a multiplex sits in the hand with the others: `stacked`,
 * one above the other with the highest throw on top (how a multiplex is
 * held), or `side` by side.
 */
export type MultiplexStyle = 'stacked' | 'side'

export const MULTIPLEX_STYLES: readonly MultiplexStyle[] = ['stacked', 'side']

/**
 * How one throw is made: how it sits in the hand with the others it is
 * thrown with, how the hand throws it, and how it was caught.
 */
export interface ThrowStyle {
  multiplex: MultiplexStyle
  throw: HandStyle
  catch: HandStyle
}

/**
 * How a pattern's throws are made: the style of every throw, except where
 * `overrides` say otherwise for a throw (by `throwKey`).
 */
export type ThrowStyles = Partial<ThrowStyle> & {
  overrides?: Record<string, Partial<ThrowStyle>>
}

export const DEFAULT_THROW_STYLE: ThrowStyle = {
  multiplex: 'stacked',
  throw: 'normal',
  catch: 'normal',
}

/**
 * Names a throw of the pattern, the same in every repeat of it: its beat in
 * the full period and which of the hand's throws on that beat it is.
 */
export const throwKey = (t: { beat: number; index: number }, fullPeriod: number) =>
  `${t.beat % fullPeriod}.${t.index}`

/**
 * How far above its catch a hand comes from for a claw catch (cm), at most:
 * the hand drops onto the prop from above, so it comes down faster than it
 * would arriving level, and meets a falling prop moving the same way.
 */
export const CLAW_LIFT_CM = 30

/** The most the lift adds to the hand's vertical speed, cm/s, so a short return is not flung. */
const CLAW_LIFT_SPEED_CM_S = 260

/**
 * The point a hand passes above its catch `cat` on the way from `from`, in a
 * return of `seconds`: over the catch, drawn a little back toward where it came from.
 */
function clawApex(from: Vec3, cat: Vec3, seconds: number): Vec3 {
  const lift = Math.min(CLAW_LIFT_CM, 0.5 * CLAW_LIFT_SPEED_CM_S * seconds)
  return [cat[0] + 0.25 * (from[0] - cat[0]), cat[1] + 0.25 * (from[1] - cat[1]), cat[2] + lift]
}

/**
 * Where an inverted throw or catch is made: about shoulder height, in the
 * juggling plane, instead of the hands' usual place a forearm lower.
 */
export const INVERTED_HEIGHT_CM = BODY.shoulderZ

/** A hand's throws on one beat: one for vanilla, one or more for a multiplex. */
interface HandEvent {
  hand: number
  beat: number
  throws: SimThrow[]
  /** How long before the throw the hand catches what it throws, in beats. */
  dwell: number
}

/**
 * Sim beats between a hand's throw slots, the steps its throws keep to: the
 * greatest common divisor of the gaps between them, over the full period.
 * On the plain beat that is two beats, the slots the choreographies are
 * written for (an async hand on every other beat, a sync pair together),
 * unless the hand throws on consecutive beats. A polyrhythm's hand keeps
 * its own rhythm on the grid, every 8 grid beats for the 4:3's left hand.
 * A hand that never throws keeps the two beats.
 */
export function slotBeats(input: SimInput, hand: number): number {
  const unit = input.unit ?? 1
  const beats = [...new Set(input.throws.filter((t) => t.hand === hand).map((t) => t.beat))].sort(
    (a, b) => a - b,
  )
  if (beats.length === 0) return 2 * unit
  let g = beats[0] + input.fullPeriod - beats[beats.length - 1]
  for (let i = 1; i < beats.length; i++) g = gcd(g, beats[i] - beats[i - 1])
  return unit === 1 ? gcd(g, 2) : g
}

/**
 * The beat a choreography is asked about for a hand's throw at `beat`: its
 * slot (counted in steps of `slot` sim beats) on the beat parity the
 * choreographies are written for, right hand even, left odd. For an async
 * pattern that is the beat itself; a sync pattern throws with both hands on
 * the even beats, so its left hand is asked about the odd beat after.
 */
const choreoBeat = (hand: number, beat: number, slot: number) => 2 * Math.floor(beat / slot) + hand

export function buildSim(
  input: SimInput,
  {
    dwellBeats,
    choreo,
    choreoPeriod,
    tempo,
    styles = {},
  }: {
    dwellBeats: number
    choreo: ChoreoFn
    choreoPeriod: number
    tempo: number
    styles?: ThrowStyles
  },
): BuildSimResult {
  // a polyrhythm's beats are a finer grid: the choreography, the dwell and
  // the tempo are in the pattern's own beats
  const unit = input.unit ?? 1
  const maxT = Math.max(0, ...input.throws.map((t) => t.height))
  // The loop repeats over the full period (and the choreography's, which is
  // in the pattern's beats), so the sim must run long enough for the
  // warm-up, a loop and the cut-off.
  // A choreography of choreoPeriod beats has lcm(choreoPeriod, 2) / 2
  // events a hand, one a slot (eventChoreo.ts), so a hand's path repeats
  // after that many of its slots.
  const slots = [slotBeats(input, 0), slotBeats(input, 1)]
  const choreoCycles = slots.map((s) => (lcm(choreoPeriod, 2) / 2) * s)
  const pathLen = choreoCycles.reduce(lcm, lcm(input.period, 2 * unit))
  const L = choreoCycles.reduce(lcm, input.fullPeriod)
  const choreoAt = (hand: number, beat: number) => choreo(hand, choreoBeat(hand, beat, slots[hand]))
  const start = Math.ceil((3 * maxT + 4) / L) * L
  const simBeats = Math.max(200 + 6 * maxT, start + 2 * L + 3 * maxT + 4)
  const horizon = simBeats + maxT

  // The input is one full period of throws; after it every prop is back
  // where it started, so repeating it is the pattern.
  const throws: SimThrow[] = []
  for (let k = 0; k * input.fullPeriod <= horizon; k++) {
    for (const t of input.throws) {
      const beat = t.beat + k * input.fullPeriod
      if (beat <= horizon) throws.push({ ...t, beat })
    }
  }
  throws.sort((a, b) => a.beat - b.beat || a.hand - b.hand || a.index - b.index)

  const balls: Ball[] = []
  const throwOf = new Map<string, SimThrow>()
  const incoming = new Map<SimThrow, number>()
  for (const t of throws) {
    balls[t.prop] ??= { id: t.prop, orbit: t.orbit }
    throwOf.set(`${t.prop}|${t.beat}`, t)
  }
  for (let i = 0; i < balls.length; i++) balls[i] ??= { id: i, orbit: 0 }
  // What lands in a throw: the height of the same prop's throw before it.
  for (const t of throws) {
    const next = throwOf.get(`${t.prop}|${t.beat + t.height}`)
    if (next) incoming.set(next, t.height)
  }

  const events = new Map<string, HandEvent>()
  const eventAt = (hand: number, beat: number) => events.get(`${hand}|${beat}`)!
  const wantedDwell = Math.min(dwellBeats, DWELL_BEATS.max) * unit
  const dwellWarnings: Violation[] = []
  // The sim runs many repeats of the pattern; each held-short beat of it is reported once.
  const clampedBeats = new Set<string>()
  for (const t of throws) {
    const key = `${t.hand}|${t.beat}`
    let e = events.get(key)
    if (!e) {
      e = { hand: t.hand, beat: t.beat, throws: [], dwell: wantedDwell }
      events.set(key, e)
    }
    e.throws.push(t)
  }
  for (const e of events.values()) {
    let d = wantedDwell
    // The hand must have caught what lands in it a quarter beat before it
    // throws it on.
    for (const t of e.throws) {
      const inc = incoming.get(t)
      if (inc !== undefined) d = Math.min(d, inc - 0.25 * unit)
    }
    e.dwell = Math.max(d, 0.1 * unit)
    // Advisory: flag beats where an incoming throw forced a shorter dwell
    // than requested.
    const beatInPattern = `${e.hand}|${e.beat % input.fullPeriod}`
    if (e.dwell < wantedDwell - 1e-9 && !clampedBeats.has(beatInPattern)) {
      clampedBeats.add(beatInPattern)
      dwellWarnings.push({
        kind: 'dwell-clamped',
        detail: `beat ${e.beat % input.fullPeriod}: dwell ${e.dwell.toFixed(2)} < requested ${wantedDwell.toFixed(2)}`,
      })
    }
  }

  // Props held together are spread around the hand's centre, the highest
  // throw first (the top of a stack), each along the axis of its own style.
  const styleOf = (t: SimThrow): ThrowStyle => ({
    multiplex: DEFAULT_THROW_STYLE.multiplex,
    throw: DEFAULT_THROW_STYLE.throw,
    catch: DEFAULT_THROW_STYLE.catch,
    ...(styles.multiplex && { multiplex: styles.multiplex }),
    ...(styles.throw && { throw: styles.throw }),
    ...(styles.catch && { catch: styles.catch }),
    ...styles.overrides?.[throwKey(t, input.fullPeriod)],
  })
  // The throw that stands for its hand's event: the highest, the one on top.
  const leadOf = (e: HandEvent) =>
    e.throws.reduce((a, b) => (b.height > a.height ? b : a), e.throws[0])
  // Where a hand catches and throws in its event, and how far each of those
  // is raised by an inverted style, which the points between them follow.
  const placed = new Map<HandEvent, { cat: Vec3; thr: Vec3; rc: number; rt: number }>()
  const placeOf = (e: HandEvent) => {
    let r = placed.get(e)
    if (!r) {
      const c = choreoAt(e.hand, e.beat)
      const style = styleOf(leadOf(e))
      const raise = (p: Vec3, s: HandStyle): Vec3 =>
        s === 'inverted' && p[2] < INVERTED_HEIGHT_CM ? [p[0], p[1], INVERTED_HEIGHT_CM] : p
      const [cat, thr] = [raise(c.cat, style.catch), raise(c.thr, style.throw)]
      r = { cat, thr, rc: cat[2] - c.cat[2], rt: thr[2] - c.thr[2] }
      placed.set(e, r)
    }
    return r
  }
  // The points between two ends, lifted by the raise of one end to the other's.
  const lifted = (via: Vec3[], from: number, to: number): Vec3[] =>
    via.map((p, i): Vec3 => [p[0], p[1], p[2] + from + ((to - from) * (i + 1)) / (via.length + 1)])
  // where a throw is among the ones its hand makes together, from the
  // highest throw (positive) to the lowest, 0 for the middle one
  const rankOf = (t: SimThrow): number => {
    const held = [...eventAt(t.hand, t.beat).throws].sort(
      (a, b) => b.height - a.height || a.index - b.index,
    )
    return (held.length - 1) / 2 - held.indexOf(t)
  }
  const offsetOf = (t: SimThrow): Vec3 => {
    const at = rankOf(t) * MULTIPLEX_SPACING_CM
    // x is sideways, z up
    return styleOf(t).multiplex === 'stacked' ? [0, 0, at] : [-at, 0, 0]
  }
  // the higher throw leans out to the side of the hand that throws it
  const bowOf = (t: SimThrow): Vec3 => [
    rankOf(t) * MULTIPLEX_SPREAD_CM * (t.hand === 0 ? 1 : -1),
    0,
    0,
  ]
  const shift = (p: Vec3, o: Vec3): Vec3 => [p[0] + o[0], p[1] + o[1], p[2] + o[2]]

  const ballSegs: Segment[][] = balls.map(() => [])
  for (const t of throws) {
    const landBeat = t.beat + t.height
    const next = throwOf.get(`${t.prop}|${landBeat}`)
    if (landBeat > horizon || !next) continue
    const off = offsetOf(next)
    const catchBeat = landBeat - eventAt(next.hand, landBeat).dwell
    const cLand = choreoAt(t.to, landBeat)
    const landed = placeOf(eventAt(next.hand, landBeat))
    const thrown = placeOf(eventAt(t.hand, t.beat))
    ballSegs[t.prop].push({
      t0: t.beat,
      t1: catchBeat,
      kind: 'flight',
      p0: shift(thrown.thr, offsetOf(t)),
      p1: shift(landed.cat, off),
      height: t.height / unit,
      ...(eventAt(t.hand, t.beat).throws.length > 1 ? { bow: bowOf(t) } : {}),
    })
    ballSegs[t.prop].push({
      t0: catchBeat,
      t1: landBeat,
      kind: 'carry',
      pts: [landed.cat, ...lifted(cLand.carryVia, landed.rc, landed.rt), landed.thr].map((p) =>
        shift(p, off),
      ),
    })
  }
  for (const segs of ballSegs) segs.sort((a, b) => a.t0 - b.t0)

  // Attach each dwell carry's adjacent flights (velocity-matched C1 joins,
  // see curve.ts carryEval). Keyed by prop + throw beat so the hand pass
  // below can share the exact same refs -- the hand≡prop invariant requires
  // both tracks to sample the identical curve.
  const carryByThrow = new Map<string, CarrySeg>()
  for (const [prop, segs] of ballSegs.entries()) {
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i]
      if (seg.kind !== 'carry') continue
      const prev = segs[i - 1]
      const next = segs[i + 1]
      if (prev?.kind === 'flight' && prev.t1 === seg.t0) seg.flightIn = prev
      if (next?.kind === 'flight' && next.t0 === seg.t1) seg.flightOut = next
      carryByThrow.set(`${prop}|${seg.t1}`, seg)
    }
  }

  const handEvents: [HandEvent[], HandEvent[]] = [[], []]
  for (const e of events.values()) handEvents[e.hand].push(e)
  const handSegs: [Segment[], Segment[]] = [[], []]
  for (const hand of [0, 1] as const) {
    const es = handEvents[hand].sort((a, b) => a.beat - b.beat)
    // A hand that never throws (the left of 40) rests at home all along.
    if (es.length === 0) {
      handSegs[hand].push({
        t0: 0,
        t1: horizon,
        kind: 'carry',
        pts: [BODY.handHome[hand]],
        props: [],
      })
    }
    for (let i = 0; i < es.length; i++) {
      const e = es[i]
      const c = choreoAt(hand, e.beat)
      const here = placeOf(e)
      // A hand holds its props together: it follows the first prop it
      // carries (velocity-matched to that prop's flights) and the others
      // ride beside it on the same path. They leave it at their own
      // speed, so their flights join with a change of velocity.
      const carries = e.throws.map((t) => carryByThrow.get(`${t.prop}|${e.beat}`))
      const lead = carries.find((seg) => seg !== undefined)
      const [flightIn, flightOut] = [lead?.flightIn, lead?.flightOut]
      for (const seg of carries) {
        if (seg) [seg.flightIn, seg.flightOut] = [flightIn, flightOut]
      }
      handSegs[hand].push({
        t0: e.beat - e.dwell,
        t1: e.beat,
        kind: 'carry',
        pts: [here.cat, ...lifted(c.carryVia, here.rc, here.rt), here.thr],
        flightIn,
        flightOut,
        props: e.throws.map((t) => t.prop),
        offsets: e.throws.map(offsetOf),
        pose: {
          from: HAND_POSES[styleOf(leadOf(e)).catch],
          to: HAND_POSES[styleOf(leadOf(e)).throw],
          grip: Math.max(HAND_GRIP[styleOf(leadOf(e)).catch], HAND_GRIP[styleOf(leadOf(e)).throw]),
        },
      })
      if (i + 1 < es.length) {
        const e2 = es[i + 1]
        const next = placeOf(e2)
        const emptyFrom = e.beat
        const emptyTo = e2.beat - e2.dwell
        const coming = [here.thr, ...lifted(c.emptyVia, here.rt, next.rc)]
        handSegs[hand].push({
          t0: emptyFrom,
          t1: emptyTo,
          kind: 'carry',
          // a claw comes down onto the prop from above, so the hand rises first
          pts:
            styleOf(leadOf(e2)).catch === 'claw'
              ? [
                  ...coming,
                  clawApex(
                    coming[coming.length - 1],
                    next.cat,
                    (emptyTo - emptyFrom) / (tempo * unit),
                  ),
                  next.cat,
                ]
              : [...coming, next.cat],
          props: [],
          pose: {
            from: HAND_POSES[styleOf(leadOf(e)).throw],
            to: HAND_POSES[styleOf(leadOf(e2)).catch],
            grip: 0,
          },
        })
      }
    }
  }

  const rawEnd = simBeats - 3 * maxT - 4
  // simBeats leaves room for at least two L between start and rawEnd
  const loopLen = Math.floor((rawEnd - start) / L) * L
  const sim: Sim = {
    balls,
    ballSegs,
    handSegs,
    loop: { start, len: loopLen, end: rawEnd },
    pathLen,
    unit,
  }

  const beatDur = 1 / (tempo * unit)
  const warnings: Violation[] = [
    ...checkReachBudget(choreo, choreoPeriod),
    ...dwellWarnings,
    ...checkPropCollision(sim, beatDur),
  ]
  return { sim, warnings }
}
