import { orbitDecomposition, lcm } from './orbit'
import type { Ball, ChoreoFn, Segment, Sim } from './types'

export function buildSim(
  vals: number[],
  { dwellBeats, choreo, choreoPeriod }: { dwellBeats: number; choreo: ChoreoFn; choreoPeriod: number },
): Sim {
  const n = vals.length
  const { orbitOf, cycles } = orbitDecomposition(vals)
  const maxT = Math.max(...vals)
  const simBeats = 200 + 6 * maxT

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
    let d = Math.min(dwellBeats, 1.9)
    if (inc !== undefined) d = Math.min(d, inc - 0.25)
    return Math.max(d, 0.1)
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
    })
    ballSegs[t.ball].push({
      t0: catchBeat,
      t1: landBeat,
      kind: 'carry',
      pts: [cLand.cat, ...cLand.carryVia, cLand.thr],
    })
  }
  for (const segs of ballSegs) segs.sort((a, b) => a.t0 - b.t0)

  const handSegs: [Segment[], Segment[]] = [[], []]
  for (const hand of [0, 1] as const) {
    const ts = handThrows[hand]
    for (let i = 0; i < ts.length; i++) {
      const b = ts[i].beat
      const d = dwellAt(b)
      const c = choreo(hand, b)
      handSegs[hand].push({ t0: b - d, t1: b, kind: 'carry', pts: [c.cat, ...c.carryVia, c.thr] })
      if (i + 1 < ts.length) {
        const b2 = ts[i + 1].beat
        const d2 = dwellAt(b2)
        const c2 = choreo(hand, b2)
        handSegs[hand].push({
          t0: b,
          t1: b2 - d2,
          kind: 'carry',
          pts: [c.thr, ...c.emptyVia, c2.cat],
        })
      }
    }
  }

  const L = lcm(lcm(n, 2), choreoPeriod)
  const start = Math.ceil((3 * maxT + 4) / L) * L
  const rawEnd = simBeats - 3 * maxT - 4
  const loopLen = Math.max(Math.floor((rawEnd - start) / L) * L, L)
  return { balls, ballSegs, handSegs, cycles, loop: { start, len: loopLen, end: rawEnd } }
}
