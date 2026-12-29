import { describe, expect, it } from 'vitest'
import { specFromChoreo } from './choreoDoc'
import { sampleTrack } from './curve'
import { joinRoutine, type RoutineThrows } from './routine'
import { buildSim } from './sim'
import { waitingProps } from './start'
import { CASCADE_3, input } from './testInputs'
import type { ChoreoFn, SimInput } from './types'

// The engine's `routine` for a 3 of 6 beats and then a 4, whose fourth prop is thrown in.
const throwOf = (beat: number, height: number, prop: number) => ({
  beat,
  hand: beat % 2,
  height,
  to: (beat + height) % 2,
  prop,
  orbit: 0,
})
const FOUNTAIN = input(
  1,
  4,
  [0, 1, 2, 3].map((b) => [b, b % 2, 0, 4, b % 2, b, b % 2]),
)
const JOINED: RoutineThrows = {
  parts: [
    { start: 0, end: 6, origin: 0, span: 2 },
    { start: 6, end: 16, origin: 6, span: 2 },
  ],
  throws: [
    ...[0, 1, 2, 3, 4, 5].map((b) => throwOf(b, 3, b % 3)),
    // 0, 1 and 2 land on 6, 7 and 8, the new one on 9
    ...Array.from({ length: 10 }, (_, i) => throwOf(6 + i, 4, i % 4)),
  ],
  loop: 12,
  arrives: [{ prop: 3, beat: 9, hand: 1 }],
}

const choreo =
  (wide: number): ChoreoFn =>
  (hand) => {
    const s = hand === 0 ? 1 : -1
    return { thr: [s * 10, 0, 100], cat: [s * wide, 0, 100], carryVia: [], emptyVia: [] }
  }
const style = (pattern: SimInput, wide: number, tempo: number) => ({
  period: pattern.period,
  spec: specFromChoreo(pattern, choreo(wide), 2),
  dwellBeats: 1.2,
  tempo,
})
const joined = () => joinRoutine(JOINED, [style(CASCADE_3, 30, 3), style(FOUNTAIN, 20, 5)])

describe('joinRoutine', () => {
  it('loops the last pattern and makes the rest once before it', () => {
    const { input: sim, opts, starts } = joined()
    expect(starts).toEqual([-12, -6])
    expect(sim.throws.map((t) => t.beat)).toEqual([0, 1, 2, 3])
    expect(sim.entry).toHaveLength(12)
    // each hand catches where the pattern it is juggling has it
    const [right] = opts.spec.entry!
    expect(right.map((e) => [e.beat, e.cat[0]])).toEqual([
      [-12, 30],
      [-10, 30],
      [-8, 30],
      [-6, 20],
      [-4, 20],
      [-2, 20],
    ])
  })

  it('goes on with a choreography that the next part has too', () => {
    // two rounds of the cascade to one of the hands, and a part that ends halfway through
    const wide: ChoreoFn = (hand, beat) => {
      const s = hand === 0 ? 1 : -1
      return {
        thr: [s * 10, 0, 100],
        cat: [s * (beat % 4 < 2 ? 20 : 40), 0, 100],
        carryVia: [],
        emptyVia: [],
      }
    }
    const twice = { ...style(CASCADE_3, 30, 4), spec: specFromChoreo(CASCADE_3, wide, 4) }
    const { opts } = joinRoutine(
      {
        parts: [
          { start: 0, end: 6, origin: 0, span: 2 },
          { start: 6, end: 18, origin: 6, span: 2 },
        ],
        throws: Array.from({ length: 18 }, (_, b) => throwOf(b, 3, b % 3)),
        loop: 12,
        arrives: [],
      },
      [twice, twice],
    )
    const [right] = opts.spec.entry!
    expect(right.map((e) => e.cat[0])).toEqual([20, 40, 20, 40, 20, 40])
  })

  it('goes from one tempo to the next', () => {
    const { tempoAt } = joined().input
    expect(tempoAt!(-12)).toBe(3)
    expect(tempoAt!(-6)).toBeCloseTo(4)
    expect(tempoAt!(0)).toBe(5)
  })

  it('has a new prop fly in and be caught, away until then', () => {
    const { input: pattern, opts } = joined()
    const { sim } = buildSim(pattern, { ...opts, minBeats: 0 })
    const [flight, dwell] = sim.ballSegs[3]
    expect(flight).toMatchObject({ kind: 'flight', p0: pattern.arrives![0].from })
    expect(dwell).toMatchObject({ kind: 'carry', hand: 1, t1: -3 })
    const beatDur = 1 / pattern.tempoAt!(dwell.t0)
    const hand = sampleTrack(sim.handSegs[1], dwell.t0, beatDur)
    sampleTrack(sim.ballSegs[3], dwell.t0, beatDur).forEach((x, k) =>
      expect(x).toBeCloseTo(hand[k]),
    )
    expect(waitingProps(sim).map((w) => w.away)).toEqual([undefined, undefined, undefined, true])
  })
})
