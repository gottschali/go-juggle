import { lcm } from './math'
import { SPIN_AXIS_LATERAL, spinTurnsForHeight } from './orientation'
import { checkPropCollision, checkReachBudget, type Violation } from './invariants'
import type { Ball, CarrySeg, ChoreoFn, Segment, Sim, SimInput } from './types'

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

export function buildSim(
  input: SimInput,
  {
    dwellBeats,
    choreo,
    choreoPeriod,
    tempo,
  }: { dwellBeats: number; choreo: ChoreoFn; choreoPeriod: number; tempo: number },
): BuildSimResult {
  const n = input.period
  const vals = new Array<number>(n).fill(0)
  const orbitOf = new Array<number>(n).fill(-1)
  for (const t of input.throws) {
    vals[t.beat] = t.height
    orbitOf[t.beat] = t.orbit
  }
  const maxT = Math.max(...vals)
  // The loop repeats over the full period (and the choreography's), so the
  // sim must run long enough for the warm-up, a loop and the cut-off.
  const L = lcm(input.fullPeriod, choreoPeriod)
  const start = Math.ceil((3 * maxT + 4) / L) * L
  const simBeats = Math.max(200 + 6 * maxT, start + 2 * L + 3 * maxT + 4)

  const landing = new Map<number, { ball: number; h: number }>()
  const balls: Ball[] = []
  const throws: { beat: number; hand: number; ball: number; h: number }[] = []
  const incoming = new Map<number, number>()
  for (let b = 0; b < simBeats + maxT + 1; b++) {
    const h = vals[b % n]
    if (h === 0) continue
    let ball: number
    const inc = landing.get(b)
    if (inc !== undefined) {
      ball = inc.ball
      incoming.set(b, inc.h)
      landing.delete(b)
    } else {
      ball = balls.length
      balls.push({ id: ball, orbit: orbitOf[b % n] })
    }
    landing.set(b + h, { ball, h })
    throws.push({ beat: b, hand: b % 2, ball, h })
  }

  const dwellAt = (b: number) => {
    const inc = incoming.get(b)
    let d = Math.min(dwellBeats, DWELL_BEATS.max)
    if (inc !== undefined) d = Math.min(d, inc - 0.25)
    return Math.max(d, 0.1)
  }

  // Advisory: flag beats where the incoming throw forced a shorter dwell
  // than requested (dwellAt's `inc - 0.25` clamp above).
  const wantedDwell = Math.min(dwellBeats, DWELL_BEATS.max)
  const dwellWarnings: Violation[] = []
  for (const b of incoming.keys()) {
    const d = dwellAt(b)
    if (d < wantedDwell - 1e-9) {
      dwellWarnings.push({
        kind: 'dwell-clamped',
        detail: `beat ${b}: dwell ${d.toFixed(2)} < requested ${wantedDwell.toFixed(2)}`,
      })
    }
  }

  const ballSegs: Segment[][] = balls.map(() => [])
  const handThrows: [typeof throws, typeof throws] = [[], []]
  for (const t of throws) handThrows[t.hand].push(t)

  for (const t of throws) {
    const landBeat = t.beat + t.h
    if (landBeat > simBeats + maxT) continue
    const dLand = dwellAt(landBeat)
    const catchBeat = landBeat - dLand
    const cLand = choreo(landBeat % 2, landBeat)
    ballSegs[t.ball].push({
      t0: t.beat,
      t1: catchBeat,
      kind: 'flight',
      p0: choreo(t.hand, t.beat).thr,
      p1: cLand.cat,
      spin: { axis: SPIN_AXIS_LATERAL, turns: spinTurnsForHeight(t.h) },
    })
    ballSegs[t.ball].push({
      t0: catchBeat,
      t1: landBeat,
      kind: 'carry',
      pts: [cLand.cat, ...cLand.carryVia, cLand.thr],
    })
  }
  for (const segs of ballSegs) segs.sort((a, b) => a.t0 - b.t0)

  // Attach each dwell carry's adjacent flights (velocity-matched C1 joins,
  // see curve.ts carryEval). Keyed by ball + throw beat so the hand pass
  // below can share the exact same refs -- the hand≡prop invariant requires
  // both tracks to sample the identical curve.
  const carryByThrow = new Map<string, CarrySeg>()
  for (const [ball, segs] of ballSegs.entries()) {
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i]
      if (seg.kind !== 'carry') continue
      const prev = segs[i - 1]
      const next = segs[i + 1]
      if (prev?.kind === 'flight' && prev.t1 === seg.t0) seg.flightIn = prev
      if (next?.kind === 'flight' && next.t0 === seg.t1) seg.flightOut = next
      carryByThrow.set(`${ball}|${seg.t1}`, seg)
    }
  }

  const handSegs: [Segment[], Segment[]] = [[], []]
  for (const hand of [0, 1] as const) {
    const ts = handThrows[hand]
    for (let i = 0; i < ts.length; i++) {
      const b = ts[i].beat
      const d = dwellAt(b)
      const c = choreo(hand, b)
      const ballCarry = carryByThrow.get(`${ts[i].ball}|${b}`)
      handSegs[hand].push({
        t0: b - d,
        t1: b,
        kind: 'carry',
        pts: [c.cat, ...c.carryVia, c.thr],
        flightIn: ballCarry?.flightIn,
        flightOut: ballCarry?.flightOut,
        props: [ts[i].ball],
      })
      if (i + 1 < ts.length) {
        const b2 = ts[i + 1].beat
        const d2 = dwellAt(b2)
        const c2 = choreo(hand, b2)
        handSegs[hand].push({
          t0: b,
          t1: b2 - d2,
          kind: 'carry',
          pts: [c.thr, ...c.emptyVia, c2.cat],
          props: [],
        })
      }
    }
  }

  const rawEnd = simBeats - 3 * maxT - 4
  const loopLen = Math.max(Math.floor((rawEnd - start) / L) * L, L)
  const sim: Sim = { balls, ballSegs, handSegs, loop: { start, len: loopLen, end: rawEnd } }

  const beatDur = 1 / tempo
  const warnings: Violation[] = [
    ...checkReachBudget(choreo, choreoPeriod),
    ...dwellWarnings,
    ...checkPropCollision(sim, beatDur),
  ]
  return { sim, warnings }
}
