import { BODY } from './body'
import { G, sampleHandPose, sampleTrack, segmentAt } from './curve'
import { gcd, lcm } from './math'
import { HAND_GRIP, HAND_POSES, type HandStyle } from './pose'
import {
  checkArmClearance,
  checkHandJumps,
  checkPropCollision,
  COLLISION_DIST_CM,
  checkReachBudget,
  ARM_CLEARANCE_CM,
  armsGap,
  type Violation,
} from './invariants'
import { solvePose } from './skeleton'
import type { AnimationSpec, PartAxis, Rel, ResolvedEvent } from './choreoDoc'
import type { Ball, CarrySeg, Segment, Sim, SimInput, SimThrow, Vec3 } from './types'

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
 * The same side by side: just over a prop's width, the two resting in the
 * palm all but touching.
 */
export const MULTIPLEX_SIDE_SPACING_CM = 8.6

/** How far apart (cm) stacked props lie one behind the other in the palm. */
const HELD_DEPTH_CM = 11

/** How much of their height apart in the stack stacked props keep while they lie one behind the other in the palm. */
const HELD_RISE = 0.55

/**
 * How far (cm) from the palm's middle three or more stacked props lie: round
 * it, each a third of a turn on from the one below and HELD_RISE higher, so
 * they fill the hand rather than reach out of it in a row.
 */
const HELD_ROUND_CM = 6.2

/**
 * How much further apart (cm) stacked props thrown to one height are at
 * their peaks than as they leave the hand: the upper ones are thrown a
 * little harder, so they don't fly all but touching.
 */
export const MULTIPLEX_LIFT_CM = 8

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
 * `overrides` say otherwise for a throw (by `throwKey`). A style left out is
 * the pose the choreography's slot gives (ChoreoEvent's catchPose and
 * throwPose), else the default; one given wins over the slot's.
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

/** A hand's way through its points and, where its vias time it, when it passes each (CarrySeg's `times`). */
interface Way {
  pts: Vec3[]
  times?: number[]
}

/**
 * The way with `p` added before its point `at`: a point of the engine's own
 * (the claw's rise, the arms uncrossing), timed between its neighbours as the
 * centripetal spline would time it there.
 */
function insertPoint(way: Way, at: number, p: Vec3): Way {
  const pts = [...way.pts.slice(0, at), p, ...way.pts.slice(at)]
  if (!way.times) return { pts }
  const step = (a: Vec3, b: Vec3) => Math.sqrt(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]))
  const [da, db] = [step(way.pts[at - 1], p), step(p, way.pts[at])]
  const [ta, tb] = [way.times[at - 1], way.times[at]]
  const t = da + db > 0 ? ta + ((tb - ta) * da) / (da + db) : (ta + tb) / 2
  return { pts, times: [...way.times.slice(0, at), t, ...way.times.slice(at)] }
}

/** A way as a segment's `pts` and `times`, its points moved by `f`. */
const timedPts = (way: Way, f?: (p: Vec3) => Vec3): Pick<CarrySeg, 'pts' | 'times'> => ({
  pts: f ? way.pts.map(f) : way.pts,
  ...(way.times && { times: way.times }),
})

/**
 * Where an inverted throw or catch is made: about shoulder height, in the
 * juggling plane, instead of the hands' usual place a forearm lower.
 */
export const INVERTED_HEIGHT_CM = BODY.shoulderZ

/**
 * How far a hand moves while its arm crosses over the other (cm: sideways,
 * forward, up); the other hand, whose arm goes under, moves as far the
 * opposite way. A hands= table of Juggling Lab puts every hand at one height
 * and depth, so crossed forearms would lie level and go through each other.
 */
export const ARM_CROSS_SHIFT: Vec3 = [0, 12, 11]

/**
 * How close (cm) the arms, crossed, have to come as the choreography has
 * them for one to go all the way over: two arm thicknesses (invariants.ts'
 * ARM_CLEARANCE_CM). Arms further apart go over less, none from twice that,
 * so a crossing whose arms pass well apart (one hand high, the other low)
 * keeps the heights it has.
 */
const ARM_CROSS_NEED_CM = ARM_CLEARANCE_CM

/** Samples a sim beat when finding where the arms cross. */
const CROSS_SAMPLES_PER_BEAT = 20

/**
 * How far (cm) one hand must be in front of the other, on average while the
 * arms are crossed, for its arm to be the one on top.
 */
const IN_FRONT_CM = 8

/** How far (cm) the hands must be past each other to count as crossed: more than rounding. */
const CROSSED_CM = 1e-6

/**
 * Over and under, from the hands' paths as the choreography has them: the
 * arms are crossed while the right hand is left of the left one, and the
 * hand the choreography has clearly in front takes its arm over the other;
 * where neither is, the one that threw last when they cross, reaching across
 * (as in a Mills mess, where the arms take turns); if both threw last
 * together, the right goes over. A throw at the moment they cross
 * counts. Returns, for a hand and a sim beat, how far its arm is over (up to
 * 1) or under (down to -1): as far as the arms need, the closer they come as
 * the choreography has them (ARM_CROSS_NEED_CM); null if the arms never
 * cross. `steady` is where the hands' paths repeat, every `len` beats from
 * `start`. Only the paths as the choreography has them decide it, so moving
 * the hands over or under changes nothing about it.
 */
function armCrossing(
  handSegs: [Segment[], Segment[]],
  throwBeats: [number[], number[]],
  beatDurAt: (t: number) => number,
  /** The first and the last beat to look at. */
  [first, horizon]: [number, number],
  steady: { start: number; len: number },
  prefer: (hand: number, t: number) => 'over' | 'under' | undefined = () => undefined,
  /** Times (in order) at which the other arm goes on top, and stays there until the next. */
  switches: number[] = [],
): ((hand: number, t: number) => number) | null {
  const n = Math.ceil((horizon - first) * CROSS_SAMPLES_PER_BEAT) + 1
  const timeOf = (i: number) => first + i / CROSS_SAMPLES_PER_BEAT
  const order = new Int8Array(n) // which arm is over: the right (1), the left (-1), none (0)
  // where an event asked for an arm over or under: there it goes over in
  // full, however far apart the arms are, so the switches of crossed arms
  // (switcharms) show even where the arms don't come close
  const explicit = new Uint8Array(n)
  const lastThrow = (beats: number[], t: number) => {
    let last = -Infinity
    for (const b of beats) if (b <= t + 0.5 / CROSS_SAMPLES_PER_BEAT) last = Math.max(last, b)
    return last
  }
  // how far the right hand is past the left, and in front of it
  const apart = Array.from({ length: n }, (_, i) => {
    const t = timeOf(i)
    const beatDur = beatDurAt(t)
    const [r, l] = [0, 1].map((h) => sampleTrack(handSegs[h], t, beatDur))
    return { past: l[0] - r[0], ahead: r[1] - l[1] }
  })
  // the arm in front while they are crossed from sample i on, 0 where neither clearly is
  const inFront = (i: number) => {
    let sum = 0
    let j = i
    for (; j < n && apart[j].past > CROSSED_CM; j++) sum += apart[j].ahead
    const mean = sum / (j - i)
    return Math.abs(mean) < IN_FRONT_CM ? 0 : Math.sign(mean)
  }
  let crossed = false
  let over = 0
  // what the events asked for when `over` was decided
  let asked = ''
  // the arm last on top, and, once a switch has been, that it stays on top
  // where the arms cross again
  let top = 0
  let switched = false
  let nextSwitch = 0
  for (let i = 0; i < n; i++) {
    const t = timeOf(i)
    while (nextSwitch < switches.length && switches[nextSwitch] <= t + 1e-9) {
      nextSwitch++
      switched = true
      if (over !== 0) over = -over
      top = -top
    }
    if (apart[i].past <= CROSSED_CM) {
      over = 0
      continue
    }
    crossed = true
    const [pr, pl] = [prefer(0, t), prefer(1, t)]
    if (pr || pl) explicit[i] = 1
    // Decided when the arms cross, and again while they stay crossed where
    // the events ask for the other arm on top (the Frantic Cascade's switch
    // at each throw); otherwise the arm on top stays there.
    if (over === 0 || ((pr || pl) && `${pr}|${pl}` !== asked)) {
      asked = `${pr}|${pl}`
      // as the events ask (an elbow rule: a crossunder goes under), else the
      // hand the choreography has in front, else the one that threw last
      if (pr === 'over' || pl === 'under') over = 1
      else if (pr === 'under' || pl === 'over') over = -1
      else if (over === 0 && switched && top !== 0) over = top
      else if (over === 0) {
        const [right, left] = throwBeats.map((beats) => lastThrow(beats, t))
        over = inFront(i) || (left > right ? -1 : 1)
      }
    }
    top = over
    order[i] = over
  }
  if (!crossed) return null
  // How far over, from how close the arms come at that moment as the
  // choreography has them: the pose is costly, so it is worked out only
  // where it is asked for, once for each moment of the hands' cycle.
  const per = steady.len * CROSS_SAMPLES_PER_BEAT
  const from = (steady.start - first) * CROSS_SAMPLES_PER_BEAT
  const need = new Map<number, number>()
  const needAt = (i: number) => {
    const key = i >= from ? from + ((i - from) % per) : i
    let k = need.get(key)
    if (k === undefined) {
      const t = timeOf(key)
      const hands = [0, 1].map((h) => sampleTrack(handSegs[h], t, beatDurAt(t))) as [Vec3, Vec3]
      const twist = [0, 1].map(
        (h) => (h === 0 ? -1 : 1) * sampleHandPose(handSegs[h], t).twist * 2 * Math.PI,
      ) as [number, number]
      const d = armsGap(solvePose({ hands, forearmTwist: twist }))[1].d
      const u = Math.min(1, Math.max(0, 2 - d / ARM_CROSS_NEED_CM))
      k = u * u * (3 - 2 * u)
      need.set(key, k)
    }
    return k
  }
  return (hand, t) => {
    const i = Math.min(n - 1, Math.max(0, Math.round((t - first) * CROSS_SAMPLES_PER_BEAT)))
    if (!order[i]) return 0
    const lift = order[i] * (explicit[i] ? 1 : needAt(i))
    return hand === 0 ? lift : -lift
  }
}

/**
 * How far (cm) forward or back a prop's throw and catch go to pass another
 * prop it would meet in the air: each of the two that far, the other way.
 */
export const PART_FLIGHTS_CM = 6

/**
 * How far out on its own side of the body's middle (cm) a hand comes back
 * to when crossed arms change which is on top: enough for the forearms to
 * pass beside each other, not through.
 */
export const UNCROSS_CM = 10

/** Per hand and beat (partKey), how far its catch and throw go: forward (+y) or up (+z). */
type Depth = Map<string, { cat: Vec3; thr: Vec3 }>

/**
 * Props that meet in the air (two crossing throws at once, a swap of two
 * 2x, a wimpy cross) pass in front of and behind each other instead: the
 * flight thrown by the right hand (or, both from one hand, the earlier)
 * goes forward, the other back, each by moving its throw and its catch
 * (ADR 0015, avoidance after the rules). Where a rule asks either throw to
 * part in height, they pass one above the other instead, the first up.
 * Looks at `len` beats from `start`; `depth` gets what is moved, by the keys
 * `keyOf` gives a hand's beats (none for one to leave alone).
 */
function partFlights(
  ballSegs: Segment[][],
  throwOf: Map<string, SimThrow>,
  start: number,
  len: number,
  beatDurAt: (t: number) => number,
  axisOf: (t: SimThrow) => PartAxis | undefined,
  keyOf: (hand: number, beat: number) => string | undefined,
  depth: Depth,
) {
  const samples = Math.max(120, Math.ceil(len * 25))
  // the throws whose flights meet, by the pair, and how close they come
  const met = new Map<string, { pair: [SimThrow, SimThrow]; d: number }>()
  for (let i = 0; i < samples; i++) {
    const t = start + (i / samples) * len
    const flying: { thrown: SimThrow; p: Vec3 }[] = []
    ballSegs.forEach((segs, prop) => {
      const seg = segmentAt(segs, t)
      const thrown = seg?.kind === 'flight' && throwOf.get(`${prop}|${seg.t0}`)
      if (thrown && t > seg.t0 && t < seg.t1)
        flying.push({ thrown, p: sampleTrack(segs, t, beatDurAt(t)) })
    })
    for (let a = 0; a < flying.length; a++) {
      for (let b = a + 1; b < flying.length; b++) {
        const [pa, pb] = [flying[a].p, flying[b].p]
        const d = Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2])
        if (d >= COLLISION_DIST_CM) continue
        const [ta, tb] = [flying[a].thrown, flying[b].thrown]
        const key = `${ta.prop}|${ta.beat}|${tb.prop}|${tb.beat}`
        met.set(key, { pair: [ta, tb], d: Math.min(d, met.get(key)?.d ?? Infinity) })
      }
    }
  }
  const move = (hand: number, beat: number, part: 'cat' | 'thr', by: Vec3) => {
    const key = keyOf(hand, beat)
    if (key === undefined) return
    const cur = depth.get(key) ?? { cat: [0, 0, 0], thr: [0, 0, 0] }
    // a point already moved one way stays there
    if (cur[part].every((c) => c === 0)) cur[part] = by
    depth.set(key, cur)
  }
  // the closest first: a point moved for them stays, so a pair that only
  // grazes does not take it the way the pair that meets head on needs
  for (const { pair } of [...met.values()].sort((a, b) => a.d - b.d)) {
    const [ta, tb] = pair
    const aFront = ta.hand !== tb.hand ? ta.hand === 0 : ta.beat <= tb.beat
    const k = axisOf(ta) === 'height' || axisOf(tb) === 'height' ? 2 : 1
    for (const [t, sign] of [
      [ta, aFront ? 1 : -1],
      [tb, aFront ? -1 : 1],
    ] as const) {
      const by: Vec3 = [0, 0, 0]
      by[k] = sign * PART_FLIGHTS_CM
      move(t.hand, t.beat, 'thr', by)
      move(t.to, t.beat + t.height, 'cat', by)
    }
  }
}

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
/**
 * Animates `input` as `spec` has its hands move (compileChoreo in
 * choreoDoc.ts, which reads a ChoreoDoc; specFromChoreo for a ChoreoFn). It
 * runs for at least `minBeats`, and always long enough for a loop: 0 is the
 * least work, for a sim that is only ever looped.
 */
export function buildSim(
  input: SimInput,
  opts: { dwellBeats: number; spec: AnimationSpec; tempo: number; minBeats?: number },
): BuildSimResult {
  const first = buildSimOnce(input, opts)
  const all = [...opts.spec.events, ...(opts.spec.entry ?? [])]
  if (!all.some((es) => es.some((e) => e.relative))) return first
  const spec = resolveRelative(input, opts.spec, first.sim, opts.tempo)
  return buildSimOnce(input, { ...opts, spec })
}

/**
 * The spec with its points measured from what moves (ResolvedEvent's
 * `relative`) put where that is, found on `sim`, the pattern built without
 * them: the other hand, the event's prop, or the prop the other hand threw
 * last, at the moment the point's anchor says.
 */
function resolveRelative(
  input: SimInput,
  spec: AnimationSpec,
  sim: Sim,
  tempo: number,
): AnimationSpec {
  const beatDurAt = beatDurOf(input, tempo)
  const { fullPeriod, entry = [] } = input
  const mod = (a: number, n: number) => ((a % n) + n) % n
  // the prop of a hand's throw at sim beat b, the highest of a multiplex
  const propAt = (hand: number, b: number) =>
    (b < 0 ? entry : input.throws)
      .filter((t) => t.hand === hand && t.beat === (b < 0 ? b : mod(b, fullPeriod)))
      .reduce<SimThrow | undefined>((a, t) => (!a || t.height > a.height ? t : a), undefined)?.prop
  const lastThrowBefore = (hand: number, time: number) => {
    let best = -Infinity
    for (const t of entry) {
      if (t.hand === hand && t.height > 0 && t.beat <= time && t.beat > best) best = t.beat
    }
    for (const t of input.throws) {
      if (t.hand !== hand || t.height <= 0) continue
      const b = t.beat + Math.floor((time - t.beat) / fullPeriod) * fullPeriod
      if (b >= 0 && b > best) best = b
    }
    return best
  }
  const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
  const place = (es: ResolvedEvent[], hand: number) =>
    es.map((e): ResolvedEvent => {
      if (!e.relative) return e
      // this event, one of the pattern's own once it has settled, its catch and the next
      const B =
        e.beat < 0
          ? e.beat
          : e.beat + Math.ceil((sim.loop.start - e.beat) / spec.cycle) * spec.cycle
      const segs = sim.handSegs[hand]
      const dwellSeg = segs.find((g) => g.kind === 'carry' && g.t1 === B)
      const emptySeg = segs.find((g) => g.kind === 'carry' && g.t0 === B)
      const tc = dwellSeg?.t0 ?? B
      const te = emptySeg?.t1 ?? B
      const ref = (to: Rel, time: number): Vec3 => {
        const beatDur = beatDurAt(time)
        if (to === 'otherHand') return sampleTrack(sim.handSegs[1 - hand], time, beatDur)
        const prop =
          to === 'prop' ? propAt(hand, B) : propAt(1 - hand, lastThrowBefore(1 - hand, time))
        return prop === undefined
          ? sampleTrack(segs, time, beatDur)
          : sampleTrack(sim.ballSegs[prop], time, beatDur)
      }
      const out = { ...e, carryVia: [...e.carryVia], emptyVia: [...e.emptyVia] }
      for (const r of e.relative) {
        if (r.point === 'cat') out.cat = add(ref(r.to, tc), r.v)
        else if (r.point === 'thr') out.thr = add(ref(r.to, B), r.v)
        else if (r.point === 'carryVia')
          out.carryVia[r.i!] = add(ref(r.to, tc + r.t! * (B - tc)), r.v)
        else out.emptyVia[r.i!] = add(ref(r.to, B + r.t! * (te - B)), r.v)
      }
      return out
    })
  const both = (es: [ResolvedEvent[], ResolvedEvent[]]): [ResolvedEvent[], ResolvedEvent[]] => [
    place(es[0], 0),
    place(es[1], 1),
  ]
  return { ...spec, events: both(spec.events), ...(spec.entry && { entry: both(spec.entry) }) }
}

/** The seconds a sim beat takes, at each beat. */
const beatDurOf = (input: SimInput, tempo: number) => (t: number) =>
  1 / ((t < 0 && input.tempoAt ? input.tempoAt(t) : tempo) * (input.unit ?? 1))

function buildSimOnce(
  input: SimInput,
  {
    dwellBeats,
    spec,
    tempo,
    minBeats = 200,
  }: {
    dwellBeats: number
    spec: AnimationSpec
    tempo: number
    minBeats?: number
  },
): BuildSimResult {
  // a polyrhythm's beats are a finer grid: the choreography, the dwell and
  // the tempo are in the pattern's own beats
  const unit = input.unit ?? 1
  const maxT = Math.max(0, ...input.throws.map((t) => t.height))
  // The loop repeats over the full period (and the choreography's, which is
  // in the pattern's beats), so the sim must run long enough for the
  // warm-up, a loop and the cut-off.
  // Rules of a period of spec.period beats (even) give a hand spec.period / 2
  // events, one a slot, so a hand's path repeats after that many of its
  // slots, and after the spec's event rules repeat.
  const slots = [slotBeats(input, 0), slotBeats(input, 1)]
  const choreoCycles = slots.map((s) => (spec.period / 2) * s)
  const pathLen = choreoCycles.reduce(lcm, lcm(lcm(input.period, 2 * unit), spec.eventCycle))
  // the spec's events by beat, which repeat every spec.cycle sim beats
  const specEvents = spec.events.map((es) => new Map(es.map((e) => [e.beat, e])))
  const entryEvents = spec.entry?.map((es) => new Map(es.map((e) => [e.beat, e])))
  const choreoAt = (hand: number, beat: number): ResolvedEvent => {
    const own = entryEvents?.[hand].get(beat)
    if (own) return own
    const e = specEvents[hand].get(((beat % spec.cycle) + spec.cycle) % spec.cycle)
    if (!e) throw new Error(`the spec has no event for hand ${hand} at beat ${beat}`)
    return e
  }
  const cycle = choreoCycles.reduce(lcm, lcm(input.fullPeriod, spec.cycle))
  // An odd number of switches of the arm on top in a cycle leaves the other
  // arm on top at its end: the animation's loop is two cycles then.
  // (a beat both hands throw on and ask to switch at switches once)
  const switchBeats = new Set<number>()
  for (let k = 0; k * input.fullPeriod < cycle; k++)
    for (const t of input.throws) {
      const beat = t.beat + k * input.fullPeriod
      if (choreoAt(t.hand, beat).elbow === 'switch') switchBeats.add(beat)
    }
  const switchesPerCycle = switchBeats.size
  const L = switchesPerCycle % 2 === 1 ? 2 * cycle : cycle
  const start = Math.ceil((3 * maxT + 4) / L) * L
  const simBeats = Math.max(minBeats + 6 * maxT, start + 2 * L + 3 * maxT + 4)
  const horizon = simBeats + maxT

  // The input is one full period of throws; after it every prop is back
  // where it started, so repeating it is the pattern.
  const throws: SimThrow[] = [...(input.entry ?? [])]
  for (let k = 0; k * input.fullPeriod <= horizon; k++) {
    for (const t of input.throws) {
      const beat = t.beat + k * input.fullPeriod
      if (beat <= horizon) throws.push({ ...t, beat })
    }
  }
  throws.sort((a, b) => a.beat - b.beat || a.hand - b.hand || a.index - b.index)
  // the beat the entry begins on, or the pattern
  const first = Math.min(0, throws[0]?.beat ?? 0)
  // What partFlights moves an event by: each of an entry's, and each of the loop's on every lap.
  const partKey = (hand: number, beat: number) => `${hand}|${beat < 0 ? beat : beat % L}`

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
  // the beat each hand last threw on
  const thrownOn = [-Infinity, -Infinity]
  for (const e of events.values()) {
    // the event's own dwell (a dwell op), else the animation's
    const own = choreoAt(e.hand, e.beat).dwell
    const wanted = own === undefined ? wantedDwell : own * unit
    let d = wanted
    // The hand must have caught what lands in it a quarter beat before it
    // throws it on.
    for (const t of e.throws) {
      const inc = incoming.get(t)
      if (inc !== undefined) d = Math.min(d, inc - 0.25 * unit)
    }
    // An entry may have a hand throw on two beats in a row: it can't catch before it has thrown.
    if (e.beat < 0) d = Math.min(d, e.beat - thrownOn[e.hand] - 0.25 * unit)
    thrownOn[e.hand] = e.beat
    e.dwell = Math.max(d, 0.1 * unit)
    // Advisory: flag beats where an incoming throw forced a shorter dwell
    // than requested.
    const beatInPattern = `${e.hand}|${e.beat % input.fullPeriod}`
    if (e.beat >= 0 && e.dwell < wanted - 1e-9 && !clampedBeats.has(beatInPattern)) {
      clampedBeats.add(beatInPattern)
      dwellWarnings.push({
        kind: 'dwell-clamped',
        detail: `beat ${e.beat % input.fullPeriod}: dwell ${e.dwell.toFixed(2)} < requested ${wanted.toFixed(2)}`,
      })
    }
  }

  // A throw back into its own hand at that hand's next slot (a 2, or a
  // polyrhythm hand's throw to its own next site) is held, not thrown,
  // unless it is written tossed (2T): the prop rides in the hand from one
  // throw to the next, as catchesPerPeriod in the siteswap engine counts it.
  // The 4 of 504 lands where the hand next throws too, but a slot later
  // than that, past the 0, so it is thrown.
  const holds = new Set(
    throws.filter(
      (t) => !t.tossed && t.to === t.hand && t.height === (t.beat < 0 ? 2 * unit : slots[t.hand]),
    ),
  )

  // Props held together are spread around the hand's centre, the highest
  // throw first (the top of a stack), each along the axis of its own style.
  // A throw's style, as the spec resolved it: the poses are its event's,
  // the multiplex its own.
  const styleOf = (t: SimThrow): ThrowStyle => {
    const e = choreoAt(t.hand, t.beat)
    return {
      multiplex: e.multiplex[t.index] ?? DEFAULT_THROW_STYLE.multiplex,
      throw: e.throwPose,
      catch: e.catchPose,
    }
  }
  // The throw that stands for its hand's event: the highest, the one on top.
  const leadOf = (e: HandEvent) =>
    e.throws.reduce((a, b) => (b.height > a.height ? b : a), e.throws[0])
  const beatDur = 1 / (tempo * unit)
  const beatDurAt = beatDurOf(input, tempo)
  // Where a hand catches, as the spec has it, or for a catch at the peak
  // where the prop stops rising: as far above its throw as its time in the
  // air lifts it to come to rest there (z0 + G T^2 / 2), at the catch's x
  // and depth. A held prop (a 2) has no flight, so its catch stays.
  const catchPoint = (e: HandEvent, c: ResolvedEvent): Vec3 => {
    if (!c.catchAtPeak) return c.cat
    const t = e.throws.reduce((a, b) => (b.height > a.height ? b : a), e.throws[0])
    const inc = incoming.get(t)
    const prev = inc === undefined ? undefined : throwOf.get(`${t.prop}|${t.beat - inc}`)
    if (!prev || holds.has(prev)) return c.cat
    const seconds = (e.beat - e.dwell - prev.beat) * beatDurAt((prev.beat + e.beat) / 2)
    const from = choreoAt(prev.hand, prev.beat).thr
    return [c.cat[0], c.cat[1], from[2] + (G * seconds * seconds) / 2]
  }
  const shift = (p: Vec3, o: Vec3): Vec3 => [p[0] + o[0], p[1] + o[1], p[2] + o[2]]

  // The props' and hands' segments, built as the choreography has them, and
  // again with the arms over and under each other where they cross (`cross`,
  // armCrossing's).
  const build = (
    cross: ((hand: number, t: number) => number) | null,
    depth: Depth | null = null,
  ) => {
    // how far a hand is moved at beat t, its arm over or under the other
    const crossShift = (hand: number, t: number): Vec3 => {
      const k = cross ? cross(hand, t) : 0
      return [k * ARM_CROSS_SHIFT[0], k * ARM_CROSS_SHIFT[1], k * ARM_CROSS_SHIFT[2]]
    }
    // the arm's over or under at a segment's ends, for the pose to lift or tuck the elbow
    const armOf = (hand: number, t0: number, t1: number) => {
      if (!cross) return {}
      const arm: [number, number] = [cross(hand, t0), cross(hand, t1)]
      return arm[0] || arm[1] ? { arm } : {}
    }
    // Where a hand catches and throws in its event, and how far each of those
    // is moved by an inverted style and by its arm crossing over or under the
    // other, which the points between them follow.
    const placed = new Map<HandEvent, { cat: Vec3; thr: Vec3; rc: Vec3; rt: Vec3 }>()
    const placeOf = (e: HandEvent) => {
      let r = placed.get(e)
      if (!r) {
        const c = choreoAt(e.hand, e.beat)
        const style = styleOf(leadOf(e))
        const raise = (p: Vec3, s: HandStyle): Vec3 =>
          s === 'inverted' && p[2] < INVERTED_HEIGHT_CM ? [p[0], p[1], INVERTED_HEIGHT_CM] : p
        // and forward or back, to part props that would meet in the air (partFlights)
        const part = depth?.get(partKey(e.hand, e.beat))
        const cat = shift(
          shift(raise(catchPoint(e, c), style.catch), crossShift(e.hand, e.beat - e.dwell)),
          part?.cat ?? [0, 0, 0],
        )
        const thr = shift(
          shift(raise(c.thr, style.throw), crossShift(e.hand, e.beat)),
          part?.thr ?? [0, 0, 0],
        )
        const moved = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
        r = { cat, thr, rc: moved(cat, catchPoint(e, c)), rt: moved(thr, c.thr) }
        placed.set(e, r)
      }
      return r
    }
    // vias moved with the ends of their way, each as far as its time is near each end
    const lifted = (via: Vec3[], times: number[] | undefined, from: Vec3, to: Vec3): Vec3[] =>
      via.map((p, i): Vec3 => {
        const u = times?.[i] ?? (i + 1) / (via.length + 1)
        return [0, 1, 2].map((k) => p[k] + from[k] + (to[k] - from[k]) * u) as Vec3
      })
    // A way through its points, timed by its vias where it has any (from 0 at
    // its start to 1 at its end); without, the points' spacing times it.
    const wayOf = (
      from: Vec3,
      via: Vec3[],
      times: number[] | undefined,
      to: Vec3,
      lift: [Vec3, Vec3],
    ): Way => ({
      pts: [from, ...lifted(via, times, ...lift), to],
      ...(via.length && times?.length === via.length && { times: [0, ...times, 1] }),
    })
    // where a throw is among the ones its hand makes together, from the
    // highest throw (positive) to the lowest, 0 for the middle one
    // Side by side, where it is from the one going furthest toward the
    // other hand (positive) to the one staying most on its own side: a
    // crossing throw before one back to its own hand, then the higher. So a
    // crossing prop leaves from inside the ones that stay and never passes
    // through them, whatever their heights ([32], [4x4]).
    const rankOf = (t: SimThrow): number => {
      const side = styleOf(t).multiplex === 'side'
      const held = [...eventAt(t.hand, t.beat).throws].sort(
        (a, b) =>
          (side ? Number(b.to !== b.hand) - Number(a.to !== a.hand) : 0) ||
          b.height - a.height ||
          a.index - b.index,
      )
      return (held.length - 1) / 2 - held.indexOf(t)
    }
    const offsetOf = (t: SimThrow): Vec3 => {
      const stacked = styleOf(t).multiplex === 'stacked'
      // a stack of three or more stands up from the hand, the lowest where
      // the lower of two is, instead of reaching through it
      const above = stacked ? Math.max(0, eventAt(t.hand, t.beat).throws.length / 2 - 1) : 0
      const at = (rankOf(t) + above) * (stacked ? MULTIPLEX_SPACING_CM : MULTIPLEX_SIDE_SPACING_CM)
      // x is sideways (positive rank nearest the middle, for either hand), z up
      return stacked ? [0, 0, at] : [-at * (t.hand === 0 ? 1 : -1), 0, 0]
    }
    // Where a prop sits when it is caught and held: stacked props lie one
    // behind the other in the palm, the one thrown on top in front and a
    // little higher, and stand up into the stack as the hand throws them.
    // The little height keeps them a prop apart on their way from the one
    // to the other: from straight behind, they would pass 7 cm apart.
    // Three or more lie round the palm (HELD_ROUND_CM).
    const heldOffsetOf = (t: SimThrow): Vec3 => {
      const o = offsetOf(t)
      const n = eventAt(t.hand, t.beat).throws.length
      if (styleOf(t).multiplex === 'stacked' && n > 2) {
        const turn = ((rankOf(t) + (n - 1) / 2) * 2 * Math.PI) / 3
        const x = HELD_ROUND_CM * Math.sin(turn) * (t.hand === 0 ? 1 : -1)
        return [x, -HELD_ROUND_CM * Math.cos(turn), o[2] * HELD_RISE]
      }
      return styleOf(t).multiplex === 'stacked'
        ? [0, (o[2] * HELD_DEPTH_CM) / MULTIPLEX_SPACING_CM, o[2] * HELD_RISE]
        : o
    }
    // Side by side, a crossing prop leans further the way it sits from the
    // others in the hand, toward where it goes, so the props part in the
    // air; one thrown back to its own hand goes straight up. Stacked props
    // keep to one line, their peaks one above the other: throws of different
    // heights are apart as it is, ones of the same height part a little.
    const bowOf = (t: SimThrow): Vec3 | null => {
      const { throws: thrown } = eventAt(t.hand, t.beat)
      if (styleOf(t).multiplex === 'stacked') {
        const level = thrown.filter((o) => o.height === t.height && !holds.has(o))
        const rank = level.reduce((sum, o) => sum + Math.sign(rankOf(t) - rankOf(o)), 0) / 2
        return rank === 0 ? null : [0, 0, rank * MULTIPLEX_LIFT_CM]
      }
      return thrown.length === 1 || t.to === t.hand
        ? null
        : [(offsetOf(t)[0] * MULTIPLEX_SPREAD_CM) / MULTIPLEX_SIDE_SPACING_CM, 0, 0]
    }
    // Whether a hand holds a prop from its event e to the next one.
    const holdsFrom = (e: HandEvent) => e.throws.some((t) => holds.has(t))
    // The hand's way from its throw in e to its catch in e2, the next event:
    // a claw comes down onto the prop from above, so the hand rises first,
    // unless it is holding a prop all the way.
    // Where the arm on top changes while the arms are crossed (the over of
    // one end, the under of the other), the hands uncross for a moment, each
    // back on its own side, and cross again the other way round, instead of
    // the arms passing through each other: a point on the way between.
    const uncrossed = (hand: number, t0: number, t1: number, way: Way): Way => {
      const { pts } = way
      if (!cross || pts.length < 2) return way
      if (cross(hand, t0) * cross(hand, t1) >= 0) return way
      const out = hand === 0 ? 1 : -1
      const [a, b] = [pts[0], pts[pts.length - 1]]
      if (a[0] * out > UNCROSS_CM && b[0] * out > UNCROSS_CM) return way
      const p: Vec3 = [out * UNCROSS_CM, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]
      // passed halfway, as the arm on top changes (sampleArmLift)
      if (!way.times) return insertPoint(way, Math.ceil(pts.length / 2), p)
      const at = way.times.findIndex((t) => t >= 0.5)
      if (Math.abs(way.times[at] - 0.5) < 1e-6) return way
      return {
        pts: [...pts.slice(0, at), p, ...pts.slice(at)],
        times: [...way.times.slice(0, at), 0.5, ...way.times.slice(at)],
      }
    }
    const betweenWay = (e: HandEvent, e2: HandEvent): Way => {
      const here = placeOf(e)
      const next = placeOf(e2)
      const c = choreoAt(e.hand, e.beat)
      const way = wayOf(here.thr, c.emptyVia, c.emptyT, next.cat, [here.rt, next.rc])
      const done = (w: Way) => uncrossed(e.hand, e.beat, e2.beat - e2.dwell, w)
      if (styleOf(leadOf(e2)).catch !== 'claw' || holdsFrom(e)) return done(way)
      const last = way.pts.length - 1
      // from its last point on, which a movement may have close before the catch
      const left = 1 - (way.times?.[last - 1] ?? 0)
      const seconds = left * (e2.beat - e2.dwell - e.beat) * beatDurAt(e.beat)
      return done(insertPoint(way, last, clawApex(way.pts[last - 1], next.cat, seconds)))
    }

    const ballSegs: Segment[][] = balls.map(() => [])
    // A held prop's way between two throws, which is its hand's.
    const holdSegs = new Set<Segment>()
    // A prop's dwell before its throw `next`, from where it lies when caught
    // to where it is thrown from, eased so it joins its flights without a
    // change of speed.
    const dwellOf = (next: SimThrow): Segment => {
      const { hand, beat } = next
      const off = offsetOf(next)
      const held = heldOffsetOf(next)
      const catchBeat = beat - eventAt(hand, beat).dwell
      const c = choreoAt(hand, beat)
      const landed = placeOf(eventAt(hand, beat))
      const stands: Vec3 = [off[0] - held[0], off[1] - held[1], off[2] - held[2]]
      return {
        t0: catchBeat,
        t1: beat,
        kind: 'carry',
        hand,
        ...timedPts(
          uncrossed(
            hand,
            catchBeat,
            beat,
            wayOf(landed.cat, c.carryVia, c.carryT, landed.thr, [landed.rc, landed.rt]),
          ),
          (p) => shift(p, held),
        ),
        ...(stands.some((d) => d !== 0) && { drift: stands, ease: true as const }),
      }
    }
    // A prop thrown to the juggler: its flight in, by no hand, and its first dwell.
    for (const a of input.arrives ?? []) {
      const next = throwOf.get(`${a.prop}|${a.beat}`)
      if (!next) throw new Error(`prop ${a.prop} arrives for beat ${a.beat} but isn't thrown then`)
      const dwell = dwellOf(next)
      ballSegs[a.prop].push(
        {
          t0: dwell.t0 - a.height,
          t1: dwell.t0,
          kind: 'flight',
          p0: a.from,
          p1: shift(placeOf(eventAt(next.hand, a.beat)).cat, heldOffsetOf(next)),
          height: a.height / unit,
        },
        dwell,
      )
    }
    for (const t of throws) {
      const landBeat = t.beat + t.height
      const next = throwOf.get(`${t.prop}|${landBeat}`)
      if (landBeat > horizon || !next) continue
      const held = heldOffsetOf(next)
      const catchBeat = landBeat - eventAt(next.hand, landBeat).dwell
      const landed = placeOf(eventAt(next.hand, landBeat))
      const thrown = placeOf(eventAt(t.hand, t.beat))
      const bow = bowOf(t)
      if (holds.has(t)) {
        // held where it was thrown from, moving to where the next throw has it
        const from = offsetOf(t)
        const drift: Vec3 = [held[0] - from[0], held[1] - from[1], held[2] - from[2]]
        const seg: Segment = {
          t0: t.beat,
          t1: catchBeat,
          kind: 'carry',
          hand: t.hand,
          ...timedPts(betweenWay(eventAt(t.hand, t.beat), eventAt(next.hand, landBeat)), (p) =>
            shift(p, from),
          ),
          ...(drift.some((d) => d !== 0) && { drift }),
        }
        holdSegs.add(seg)
        ballSegs[t.prop].push(seg)
      } else {
        ballSegs[t.prop].push({
          t0: t.beat,
          t1: catchBeat,
          kind: 'flight',
          p0: shift(thrown.thr, offsetOf(t)),
          p1: shift(landed.cat, held),
          height: t.height / unit,
          hand: t.hand,
          ...(bow && { bow }),
        })
      }
      ballSegs[t.prop].push(dwellOf(next))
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
        if (seg.kind !== 'carry' || holdSegs.has(seg)) continue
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
        // A prop waiting in the opening pile has no preceding carry on its
        // track. Match its launch velocity too, so the hand scoops up into
        // the first release instead of sliding straight across.
        const first = !lead ? ballSegs[e.throws[0].prop][0] : undefined
        const flightOut =
          lead?.flightOut ?? (first?.kind === 'flight' && first.t0 === e.beat ? first : undefined)
        const flightIn = lead?.flightIn
        for (const seg of carries) {
          if (seg) [seg.flightIn, seg.flightOut] = [flightIn, flightOut]
        }
        handSegs[hand].push({
          t0: e.beat - e.dwell,
          t1: e.beat,
          kind: 'carry',
          ...timedPts(
            uncrossed(
              hand,
              e.beat - e.dwell,
              e.beat,
              wayOf(here.cat, c.carryVia, c.carryT, here.thr, [here.rc, here.rt]),
            ),
          ),
          flightIn,
          flightOut,
          props: e.throws.map((t) => t.prop),
          offsets: e.throws.map(heldOffsetOf),
          ...(e.throws.some((t) => styleOf(t).multiplex === 'stacked' && offsetOf(t)[2] !== 0) && {
            offsetsTo: e.throws.map(offsetOf),
            ease: true as const,
          }),
          ...armOf(hand, e.beat - e.dwell, e.beat),
          pose: {
            from: HAND_POSES[styleOf(leadOf(e)).catch],
            to: HAND_POSES[styleOf(leadOf(e)).throw],
            grip: Math.max(
              HAND_GRIP[styleOf(leadOf(e)).catch],
              HAND_GRIP[styleOf(leadOf(e)).throw],
            ),
          },
        })
        // a hand that only throws in the entry goes back to rest
        if (i + 1 === es.length && e.beat < 0) {
          handSegs[hand].push({
            t0: e.beat,
            t1: e.beat + 2 * unit,
            kind: 'carry',
            pts: [here.thr, BODY.handHome[hand]],
            ...(flightOut && { thrownAtStart: flightOut }),
            props: [],
          })
        }
        if (i + 1 < es.length) {
          const e2 = es[i + 1]
          // the props it holds on to (2s), which ride along its way
          const kept = e.throws.filter((t) => holds.has(t))
          // An empty hand follows through after its throw and moves into its
          // next catch with the prop. A held prop's way stays as it is: the
          // prop's own track is the same curve.
          const next = e2.throws
            .map((t) => carryByThrow.get(`${t.prop}|${e2.beat}`))
            .find((seg) => seg !== undefined)
          // Where the arms cross, the hands go round each other as the
          // over and under has them, without the follow-through.
          const crossing = armOf(hand, e.beat, e2.beat - e2.dwell)
          // With hardly a moment between them (the longest dwells), the
          // hand only gets from one to the other.
          const short = e2.beat - e2.dwell - e.beat < 0.25 * unit
          const momentum =
            kept.length || short || 'arm' in crossing
              ? {}
              : {
                  ...(flightOut && { thrownAtStart: flightOut }),
                  ...(next?.flightIn && { caughtAtEnd: next.flightIn }),
                }
          const [from, to] = [styleOf(leadOf(e)).throw, styleOf(leadOf(e2)).catch]
          handSegs[hand].push({
            t0: e.beat,
            t1: e2.beat - e2.dwell,
            kind: 'carry',
            ...timedPts(betweenWay(e, e2)),
            ...momentum,
            props: kept.map((t) => t.prop),
            ...crossing,
            ...(kept.length && {
              offsets: kept.map(offsetOf),
              offsetsTo: kept.map((t) =>
                heldOffsetOf(throwOf.get(`${t.prop}|${t.beat + t.height}`)!),
              ),
            }),
            pose: {
              from: HAND_POSES[from],
              to: HAND_POSES[to],
              grip: kept.length ? Math.max(HAND_GRIP[from], HAND_GRIP[to]) : 0,
            },
          })
        }
      }
    }
    return { ballSegs, handSegs }
  }
  const plain = build(null)
  const throwBeats: [number[], number[]] = [[], []]
  for (const e of events.values()) throwBeats[e.hand].push(e.beat)
  // a hand's elbow at beat t: its event's, from the catch to the next catch
  const byCatch = [0, 1].map((h) =>
    [...events.values()].filter((e) => e.hand === h).sort((a, b) => a.beat - b.beat),
  )
  // a hand's next throw from beat t on, one at t included: at its throw a
  // hand is the thrower
  const nextThrow = (beats: number[], t: number) => {
    let next = Infinity
    for (const b of beats) if (b >= t - 1e-9 && b < next) next = b
    return next
  }
  const prefer = (hand: number, t: number): 'over' | 'under' | undefined => {
    const es = byCatch[hand]
    let lo = 0
    let hi = es.length - 1
    if (hi < 0 || es[0].beat - es[0].dwell > t) return undefined
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (es[mid].beat - es[mid].dwell <= t) lo = mid
      else hi = mid - 1
    }
    const elbow = choreoAt(hand, es[lo].beat).elbow
    // a switch is no lasting wish, but a change at its throw (armCrossing's `switches`)
    if (elbow === 'switch') return undefined
    if (elbow !== 'throwing') return elbow
    // over while this hand throws next of the two; where both throw at once
    // (a sync pattern), each in turn: the right on every other sync throw
    const [mine, theirs] = [throwBeats[hand], throwBeats[1 - hand]].map((b) => nextThrow(b, t))
    if (Math.abs(mine - theirs) > 1e-9) return mine < theirs ? 'over' : 'under'
    const rightsTurn = Math.round(mine / (2 * unit)) % 2 === 0
    return rightsTurn === (hand === 0) ? 'over' : 'under'
  }
  // the throws at which the other arm goes on top, in order
  const switches = [
    ...new Set(
      [...events.values()]
        .filter((e) => choreoAt(e.hand, e.beat).elbow === 'switch')
        .map((e) => e.beat),
    ),
  ].sort((a, b) => a - b)
  const cross = armCrossing(
    plain.handSegs,
    throwBeats,
    beatDurAt,
    [first, horizon],
    { start, len: pathLen },
    prefer,
    switches,
  )
  const crossed = cross ? build(cross) : plain
  const depth: Depth = new Map()
  const part = (from: number, len: number) =>
    partFlights(
      crossed.ballSegs,
      throwOf,
      from,
      len,
      beatDurAt,
      (t) => choreoAt(t.hand, t.beat).part,
      (hand, beat) => (from < 0 && beat >= 0 ? undefined : partKey(hand, beat)),
      depth,
    )
  part(start, L)
  if (first < 0) part(first, -first)
  const { ballSegs, handSegs } = depth.size ? build(cross, depth) : crossed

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
    ...(input.tempoAt && { tempoAt: input.tempoAt }),
  }

  const warnings: Violation[] = [
    ...checkReachBudget(spec),
    ...dwellWarnings,
    ...checkPropCollision(sim, beatDur),
    ...checkArmClearance(sim, beatDur),
    ...checkHandJumps(sim, beatDur),
  ]
  return { sim, warnings }
}
