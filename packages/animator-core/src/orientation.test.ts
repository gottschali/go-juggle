import { describe, expect, it } from 'vitest'
import { buildSim } from './sim'
import { P531 } from './testInputs'
import { sampleOrientation, spinTurnsForHeight } from './orientation'
import type { ChoreoEvent, ChoreoFn, Quat } from './index'

// Prop orientation channel + multiplex typing. Position sampling is
// untouched by these features (goldens prove that); this pins the new
// channel's own semantics.
const cascadeChoreo: ChoreoFn = (hand): ChoreoEvent => {
  const s = hand === 0 ? 1 : -1
  return {
    thr: [s * 7, 0, 100],
    cat: [s * 33, 0, 100],
    carryVia: [[s * 22, 0, 90]],
    emptyVia: [[s * 22, 0, 108]],
  }
}

const angleOf = (q: Quat) => 2 * Math.acos(Math.min(1, Math.max(-1, q[3])))
const norm = (q: Quat) => Math.hypot(q[0], q[1], q[2], q[3])

describe('spinTurnsForHeight', () => {
  it('follows the club convention (3 single, 4 double, 5 triple; low throws flat)', () => {
    expect([0, 1, 2, 3, 4, 5, 7, 11].map(spinTurnsForHeight)).toEqual([0, 0, 0, 1, 2, 3, 5, 9])
  })
})

describe('sampleOrientation', () => {
  const { sim } = buildSim(P531, {
    dwellBeats: 1.3,
    choreo: cascadeChoreo,
    choreoPeriod: 2,
    tempo: 4,
  })

  it('buildSim attaches spin from the throw height', () => {
    const flights = sim.ballSegs.flat().filter((s) => s.kind === 'flight')
    expect(flights.length).toBeGreaterThan(0)
    const turns = new Set(flights.map((f) => f.spin?.turns))
    // 531: heights 5, 3, 1 -> 3, 1, 0 turns
    expect([...turns].sort()).toEqual([0, 1, 3])
  })

  it('is the identity rotation at release and catch for integer spin counts', () => {
    const flight = sim.ballSegs.flat().find((s) => s.kind === 'flight' && s.spin?.turns === 3)!
    for (const t of [flight.t0, flight.t1]) {
      const q = sampleOrientation(
        sim.ballSegs.find((segs) => segs.includes(flight))!,
        t,
      )
      // 2π·k about an axis is the identity orientation (w = ±1, double cover)
      expect(Math.abs(q[3])).toBeCloseTo(1, 6)
    }
  })

  it('reaches half of its rotations mid-flight', () => {
    const segs = sim.ballSegs.find((s) =>
      s.some((x) => x.kind === 'flight' && x.spin?.turns === 1),
    )!
    const flight = segs.find((s) => s.kind === 'flight' && s.spin?.turns === 1)!
    const q = sampleOrientation(segs, (flight.t0 + flight.t1) / 2)
    expect(norm(q)).toBeCloseTo(1, 9)
    expect(angleOf(q)).toBeCloseTo(Math.PI, 6) // half of one full turn
    expect(Math.abs(q[0])).toBeCloseTo(1, 6) // about the lateral axis
  })

  it('holds still during carries for integer spin counts', () => {
    const segs = sim.ballSegs[0]
    const carry = segs.find((s) => s.kind === 'carry' && s.flightIn)!
    const qs = [0, 0.3, 0.7, 1].map((u) =>
      sampleOrientation(segs, carry.t0 + u * (carry.t1 - carry.t0)),
    )
    for (const q of qs) expect(Math.abs(q[3])).toBeCloseTo(1, 6)
  })
})

describe('multiplex typing: props[] on hand carries', () => {
  const { sim } = buildSim(P531, {
    dwellBeats: 1.3,
    choreo: cascadeChoreo,
    choreoPeriod: 2,
    tempo: 4,
  })

  it('dwell carries hold exactly the thrown ball; empty segments hold nothing', () => {
    for (const hand of [0, 1] as const) {
      for (const seg of sim.handSegs[hand]) {
        if (seg.kind !== 'carry') continue
        expect(seg.props).toBeDefined()
        if (seg.props!.length === 1) {
          // dwell carry: when the outgoing flight is linked (i.e. not cut
          // off at the sim boundary), it must belong to the held ball
          if (seg.flightOut) expect(sim.ballSegs[seg.props![0]]).toContain(seg.flightOut)
        } else {
          // empty-hand segment: holds nothing, has no adjacent flights
          expect(seg.props).toEqual([])
          expect(seg.flightOut).toBeUndefined()
          expect(seg.flightIn).toBeUndefined()
        }
      }
    }
  })
})
