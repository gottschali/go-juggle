import {
  buildSim,
  heldEnd,
  PROP_SPINS,
  specFromChoreo,
  type FlightSeg,
} from '@gojuggle/animator-core'
import { expect, it } from 'vitest'
import { CASCADE_3 } from '../../animator-core/src/testInputs'
import { looksOf, blendAt } from './looks'
import type { Act, PropStyle } from './types'

const spec = specFromChoreo(
  CASCADE_3,
  (hand) => {
    const s = hand === 0 ? 1 : -1
    return { thr: [s * 10, 0, 100], cat: [s * 30, 0, 100], carryVia: [], emptyVia: [] }
  },
  2,
)
const { sim } = buildSim(CASCADE_3, { dwellBeats: 1.3, tempo: 4, spec, minBeats: 0 })
const style = (type: PropStyle['type'], spin?: object): PropStyle => ({
  type,
  colors: ['#ff0000'],
  overrides: {},
  ...(spin && { spins: { [type]: spin } }),
})
const looks = (ball: number, acts: Act[]) =>
  looksOf(acts, sim.balls[ball], sim.ballSegs[ball], sim.loop)

it('changes a prop into another at the top of its first throw in the act', () => {
  // ball 1 is thrown on beats 1, 4, 7 and so on, and flies until it is caught
  const [ball, club] = looks(1, [
    { beat: 0, prop: style('ball') },
    { beat: 5, prop: style('club') },
  ])
  expect([ball.type, club.type]).toEqual(['ball', 'club'])
  expect(club.from).toBeCloseTo((7 + (10 - 1.3)) / 2)
  expect(blendAt([ball, club], club.from)?.mix).toBeCloseTo(0.5)
  expect(blendAt([ball, club], club.from + 1)).toBeNull()
})

it('throws a club that half turns left the wrong way round once more before the next spin', () => {
  const { normal } = PROP_SPINS.club
  const acts = (beat: number): Act[] => [
    { beat: 0, prop: style('club', { ...normal, turns: 0.5 }) },
    { beat, prop: style('club', normal) },
  ]
  // ball 0's flights from beats 0, 3 and 6: after one half it is held by its body
  for (const [beat, changes] of [
    [2, 6],
    [5, 6],
    [7, 12],
  ]) {
    const [{ motion }] = looks(0, acts(beat))
    expect(motion!.later.map((l) => l.from)).toEqual([changes])
    const after = sim.ballSegs[0].filter(
      (s): s is FlightSeg => s.kind === 'flight' && s.t0 >= changes,
    )
    expect(after.every((f) => heldEnd(motion!, f) === 0)).toBe(true)
  }
})
