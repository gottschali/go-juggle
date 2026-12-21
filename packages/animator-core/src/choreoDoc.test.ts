import { describe, expect, it } from 'vitest'
import {
  choreoSlotOf,
  compileChoreo,
  parseAnchor,
  type Anchor,
  CROSSED_WIDTH,
  HAND_OFF_GAP_CM,
  SPLIT_SELF_CATCH,
  docFromSettings,
  movementOfDoc,
  narrower,
  type ChoreoDoc,
  type Library,
  type Rule,
} from './choreoDoc'
import type { EventChoreo } from './eventChoreo'
import { CASCADE_3, CROSSING_4X, MULTIPLEX_34_1, P531, SPLIT_32 } from './testInputs'
import type { Vec3 } from './types'

// The rules of doc/adr/0015-choreography-model.md, on small docs.

const place = (at: 'catch' | 'throw', v: Vec3, select: Rule['select'] = {}): Rule => ({
  select,
  at,
  ops: [{ op: 'place', v }],
})

const doc = (...rules: Rule[]): ChoreoDoc => ({ version: 1, rules })

const STYLE: Library = {
  // a cascade in the mirrored frame: one rule pair serves both hands
  cascade: { label: 'Cascade', rules: [place('catch', [33, 0, 100]), place('throw', [7, 0, 100])] },
  claws: {
    label: 'Claws',
    rules: [{ select: {}, at: 'catch', ops: [{ op: 'pose', pose: 'claw' }] }],
  },
  across: { label: 'Across', position: [-20, 0, 110] },
}

const first = (d: ChoreoDoc, input = CASCADE_3, lib = STYLE) => compileChoreo(d, input, lib)

describe('selectors', () => {
  it('narrower: more fields set, the same values', () => {
    expect(narrower({ hand: 1, height: 5 }, { height: 5 })).toBe(true)
    expect(narrower({ height: 5 }, { hand: 1, height: 5 })).toBe(false)
    expect(narrower({ hand: 1 }, { height: 5 })).toBe(false)
    expect(narrower({ height: 5 }, { hand: 1 })).toBe(false)
    expect(narrower({ beat: { period: 2, i: 0 } }, {})).toBe(true)
    expect(narrower({ event: { cycle: 3, i: 0 } }, { hand: 0, height: 5 })).toBe(true)
  })

  it('select by hand, height and beat', () => {
    const spec = first(
      doc(
        { select: {}, mods: [{ id: 'cascade' }] },
        place('throw', [0, 0, 120], { height: 5 }),
        place('catch', [40, 0, 100], { hand: 1 }),
      ),
      P531,
    )
    const fives = spec.events.flat().filter((e) => e.beat % 3 === 0)
    expect(fives.every((e) => Math.abs(e.thr[0]) === 0 && e.thr[2] === 120)).toBe(true)
    expect(spec.events[1].every((e) => e.cat[0] === -40)).toBe(true)
    // (but where the left hands it a 1, from the style: see the hand-off)
    expect(spec.events[0].every((e) => e.cat[0] === 33 || e.from.cat === 'default')).toBe(true)
  })

  it('select the throws of one prop', () => {
    const spec = first(doc(place('throw', [5, 0, 100]), place('throw', [50, 0, 130], { prop: 0 })))
    // on a 3, prop 0 throws every third beat
    const props = spec.events
      .flat()
      .sort((a, b) => a.beat - b.beat)
      .map((e) => e.thr[2])
    expect(props.slice(0, 6)).toEqual([130, 100, 100, 130, 100, 100])
    expect(spec.eventCycle).toBe(CASCADE_3.fullPeriod)
  })

  it('select the events that throw one prop, or several at once', () => {
    const spec = first(
      doc(place('throw', [7, 0, 100]), place('throw', [0, 0, 100], { multiplex: false })),
      MULTIPLEX_34_1,
    )
    // the right hand throws [34] on even beats, the left a 1 on odd ones
    expect(spec.events[0].every((e) => e.thr[0] === 7)).toBe(true)
    expect(spec.events[1].every((e) => e.thr[0] === 0)).toBe(true)
  })

  it('select a 2 tossed (2T) apart from one held (2)', () => {
    // 42 with the left's 2 tossed on beat 1 and held on beat 3
    const input = {
      period: 2,
      fullPeriod: 4,
      throws: [
        { beat: 0, hand: 0, index: 0, height: 4, to: 0, prop: 0, orbit: 0 },
        { beat: 1, hand: 1, index: 0, height: 2, to: 1, prop: 1, orbit: 1, tossed: true },
        { beat: 2, hand: 0, index: 0, height: 4, to: 0, prop: 2, orbit: 0 },
        { beat: 3, hand: 1, index: 0, height: 2, to: 1, prop: 1, orbit: 1 },
      ],
    }
    const spec = first(
      doc(place('throw', [7, 0, 100]), place('throw', [7, 0, 120], { tossed: true })),
      input,
    )
    expect(spec.events[1].map((e) => [e.beat, e.thr[2]])).toEqual([
      [1, 120],
      [3, 100],
    ])
  })

  it('select by the throw an event catches', () => {
    const spec = first(
      doc(place('catch', [30, 0, 100]), place('catch', [40, 0, 130], { caught: { height: 5 } })),
      P531,
    )
    // on 531 the 5 thrown on beat 0 lands on beat 2 of every 3, which throws the 1
    const all = spec.events.flat()
    expect(all.filter((e) => e.beat % 3 === 2).every((e) => e.cat[2] === 130)).toBe(true)
    expect(all.filter((e) => e.beat % 3 === 1).every((e) => e.cat[2] === 100)).toBe(true)
    expect(narrower({ caught: { height: 5 }, hand: 0 }, { caught: { height: 5 } })).toBe(true)
  })
})

describe('defaults', () => {
  it('a 1 flies to the other hand by default', () => {
    const spec = first(doc({ select: {}, mods: [{ id: 'cascade' }] }), P531)
    const catcher = spec.events[1].find((e) => e.beat === 3)!
    expect(catcher.cat).toEqual([-33, 0, 100])
  })

  it('a 1 with the arms crossed is a hand-off: the catching hand takes it a prop from the throwing one', () => {
    const spec = first(
      doc(
        { select: {}, mods: [{ id: 'cascade' }] },
        { select: {}, ops: [{ op: 'transform', kind: 'crossed' }] },
      ),
      P531,
    )
    // 531's 1: the right throws it on beat 2 from across, the left catches it for beat 3
    const thrower = spec.events[0].find((e) => e.beat === 2)!
    const catcher = spec.events[1].find((e) => e.beat === 3)!
    expect(thrower.thr[0]).toBeLessThan(0)
    expect(
      Math.hypot(catcher.cat[0] - thrower.thr[0], catcher.cat[2] - thrower.thr[2]),
    ).toBeCloseTo(HAND_OFF_GAP_CM)
    expect(catcher.from.cat).toBe('default')
    expect(catcher.defaults).toEqual(['handoff'])
  })

  it('a nodefault rule leaves the hand-off out for the events it selects', () => {
    const spec = first(
      doc(
        { select: {}, mods: [{ id: 'cascade' }] },
        { select: {}, ops: [{ op: 'transform', kind: 'crossed' }] },
        { select: { hand: 1 }, ops: [{ op: 'nodefault', default: 'handoff' }] },
      ),
      P531,
    )
    const catcher = spec.events[1].find((e) => e.beat === 3)!
    expect(catcher.defaults).toBeUndefined()
    expect(catcher.from.cat).not.toBe('default')
    expect(catcher.from.nodefault).toEqual([2])
  })

  it('but a 1 slammed down drops to the catch, the hand not coming up for it', () => {
    const spec = first(
      doc(
        { select: {}, mods: [{ id: 'cascade' }] },
        {
          select: { height: 1 },
          at: 'throw',
          ops: [
            { op: 'offset', v: [0, 0, 38] },
            { op: 'pose', pose: 'claw' },
          ],
        },
      ),
      P531,
    )
    const catcher = spec.events[1].find((e) => e.beat === 3)!
    expect(catcher.cat).toEqual([-33, 0, 100])
  })

  it('a split multiplex catches its own 2 near where it threw it', () => {
    const split = (style: 'side' | 'stacked') =>
      first(
        doc(
          { select: {}, mods: [{ id: 'cascade' }] },
          { select: {}, ops: [{ op: 'multiplex', style }] },
        ),
        SPLIT_32,
      ).events[0][0]
    // from the throw at 7 toward the usual catch at 33, only part of the way
    expect(split('side').cat[0]).toBeCloseTo(7 + (33 - 7) * SPLIT_SELF_CATCH)
    expect(split('stacked').cat[0]).toBe(33)
  })

  it("leaves a trick's own movement where it is", () => {
    const spec = first(doc(place('throw', [7, 0, 100]), place('catch', [33, 0, 100])), P531)
    expect(spec.events[1].find((e) => e.beat === 3)!.cat).toEqual([-33, 0, 100])
  })
})

describe('precedence', () => {
  it('the narrower rule wins wherever it sits', () => {
    const spec = first(doc(place('throw', [1, 0, 100], { hand: 0 }), place('throw', [2, 0, 100])))
    expect(spec.events[0][0].thr).toEqual([1, 0, 100])
    expect(spec.events[1][0].thr).toEqual([-2, 0, 100])
  })

  it('otherwise the later', () => {
    const spec = first(
      doc(place('throw', [1, 0, 100], { hand: 0 }), place('throw', [2, 0, 100], { height: 3 })),
    )
    expect(spec.events[0][0].thr).toEqual([2, 0, 100])
  })

  it('an entry competes through the rule that applies it', () => {
    // the style's rules are narrower than a modifier's, but the modifier,
    // applied to all after the style, wins
    const lib: Library = {
      ...STYLE,
      perbeat: {
        label: 'Per beat',
        rules: [
          {
            select: { beat: { period: 2, i: 0 } },
            at: 'catch',
            ops: [{ op: 'pose', pose: 'penguin' }],
          },
        ],
      },
    }
    const spec = first(
      doc({ select: {}, mods: [{ id: 'perbeat' }] }, { select: {}, mods: [{ id: 'claws' }] }),
      CASCADE_3,
      lib,
    )
    expect(spec.events[0][0].catchPose).toBe('claw')
    expect(spec.events[0][0].from.catchPose).toEqual([1, 0, 0])
  })

  it('offsets add up', () => {
    const up: Rule = { select: {}, at: 'catch', ops: [{ op: 'offset', v: [2, 0, 5] }] }
    const spec = first(doc({ select: {}, mods: [{ id: 'cascade' }] }, up, up))
    // outward for both hands
    expect(spec.events[0][0].cat).toEqual([37, 0, 110])
    expect(spec.events[1][0].cat).toEqual([-37, 0, 110])
  })
})

describe('transforms', () => {
  const style: Rule = { select: {}, mods: [{ id: 'cascade' }] }

  it('reverse swaps what the rules before it made, not what comes after', () => {
    const spec = first(
      doc(
        style,
        { select: {}, at: 'throw', ops: [{ op: 'pose', pose: 'inverted' }] },
        { select: {}, ops: [{ op: 'transform', kind: 'reverse' }] },
        { select: {}, mods: [{ id: 'claws' }] },
      ),
    )
    const e = spec.events[0][0]
    expect(e).toMatchObject({
      cat: [7, 0, 100],
      thr: [33, 0, 100],
      catchPose: 'claw',
      throwPose: 'normal',
    })
  })

  it('reverse runs the ways the other way round', () => {
    const via = (t: number, v: Vec3): Rule => ({
      select: {},
      at: `dwell@${t}`,
      ops: [{ op: 'via', v }],
    })
    const spec = first(
      doc(style, via(0.25, [10, 0, 90]), via(0.75, [20, 0, 80]), {
        select: {},
        ops: [{ op: 'transform', kind: 'reverse' }],
      }),
    )
    expect(spec.events[0][0].carryVia).toEqual([
      [20, 0, 80],
      [10, 0, 90],
    ])
  })

  it('crossed puts each hand on the other side, its scoop narrower', () => {
    const spec = first(doc(style, { select: {}, ops: [{ op: 'transform', kind: 'crossed' }] }))
    // the cascade's throw at 7 and catch at 33, about their middle at 20
    const [thr, cat] = [20 + (7 - 20) * CROSSED_WIDTH, 20 + (33 - 20) * CROSSED_WIDTH]
    expect(spec.events[0][0].thr[0]).toBeCloseTo(-thr)
    expect(spec.events[0][0].cat[0]).toBeCloseTo(-cat)
    expect(spec.events[1][0].thr[0]).toBeCloseTo(thr)
  })

  it("mirror gives each hand the other's part", () => {
    const spec = first(
      doc(style, place('throw', [15, 0, 175], { hand: 1 }), {
        select: {},
        ops: [{ op: 'transform', kind: 'mirror' }],
      }),
    )
    expect(spec.events[0][0].thr).toEqual([15, 0, 175])
    expect(spec.events[1][0].thr).toEqual([-7, 0, 100])
  })
})

describe('anchors', () => {
  it('read catch, throw and a fraction of a part', () => {
    expect(parseAnchor('catch')).toBe('catch')
    expect(parseAnchor('empty@0.25')).toEqual({ part: 'empty', t: 0.25 })
    expect(parseAnchor('dwell@1.5' as Anchor)).toBeNull()
  })

  it("an elbow over or under is the event's", () => {
    const spec = first(
      doc(
        { select: {}, mods: [{ id: 'cascade' }] },
        {
          select: { hand: 1 },
          at: 'throw',
          ops: [{ op: 'elbow', elbow: 'under' }],
        },
      ),
    )
    expect(spec.events[1][0].elbow).toBe('under')
    expect(spec.events[0][0].elbow).toBeUndefined()
  })
})

describe('parameters', () => {
  const lib: Library = {
    ...STYLE,
    lift: {
      label: 'Lift',
      params: {
        by: { kind: 'number', default: 10, min: 0, max: 50 },
        side: { kind: 'choice', default: 'in', options: ['in', 'out'] },
      },
      rules: [
        { select: {}, at: 'throw', ops: [{ op: 'offset', v: [0, 0, 1], by: 'by' }] },
        { select: {}, at: 'throw', when: { side: 'out' }, ops: [{ op: 'offset', v: [5, 0, 0] }] },
      ],
    },
  }
  const throwOf = (params?: Record<string, string | number>) =>
    compileChoreo(
      doc(
        { select: {}, mods: [{ id: 'cascade' }] },
        { select: {}, mods: [{ id: 'lift', params }] },
      ),
      CASCADE_3,
      lib,
    )
  it('scale an op by a number, its default when left out, within its bounds', () => {
    expect(throwOf().events[0][0].thr).toEqual([7, 0, 110])
    expect(throwOf({ by: 30 }).events[0][0].thr).toEqual([7, 0, 130])
    expect(throwOf({ by: 99 }).events[0][0].thr).toEqual([7, 0, 150])
  })

  it('pick rules by a choice', () => {
    expect(throwOf({ side: 'out' }).events[0][0].thr).toEqual([12, 0, 110])
    const wrong = throwOf({ side: 'up', size: 2 })
    expect(wrong.events[0][0].thr).toEqual([7, 0, 110])
    expect(wrong.problems).toEqual(['lift: side is one of in, out', 'lift has no parameter size'])
  })
})

describe('circles and peaks', () => {
  it("a circle takes the part's way round a loop above where it starts", () => {
    const spec = first(
      doc(
        { select: {}, mods: [{ id: 'cascade' }] },
        {
          select: { hand: 0 },
          at: 'dwell@0',
          ops: [{ op: 'circle', radius: 10, turn: 'outward' }],
        },
      ),
    )
    const [first4, ...rest] = spec.events[0][0].carryVia
    expect(rest).toHaveLength(3)
    // outward: in (toward the middle) first from the catch at x 33, then up and out
    expect(first4[0]).toBeLessThan(33)
    expect(Math.max(...spec.events[0][0].carryVia.map((p) => p[2]))).toBeGreaterThan(115)
  })

  it('a peak catch is marked for buildSim', () => {
    const spec = first(
      doc(
        { select: {}, mods: [{ id: 'cascade' }] },
        {
          select: { hand: 1 },
          at: 'catch',
          ops: [{ op: 'peak' }],
        },
      ),
    )
    expect(spec.events[1][0].catchAtPeak).toBe(true)
    expect(spec.events[0][0].catchAtPeak).toBeUndefined()
  })
})

describe('points measured from what moves', () => {
  it('keep where they were and say what they are measured from, mirrored for the hand', () => {
    const spec = first(
      doc(
        { select: {}, mods: [{ id: 'cascade' }] },
        { select: {}, at: 'catch', ops: [{ op: 'place', v: [8, 0, 0], rel: 'otherHand' }] },
        { select: {}, at: 'catch', ops: [{ op: 'offset', v: [0, 0, 5] }] },
      ),
    )
    const [right, left] = [spec.events[0][0], spec.events[1][0]]
    expect(right.cat).toEqual([33, 0, 105])
    expect(right.relative).toEqual([{ point: 'cat', to: 'otherHand', v: [8, 0, 5] }])
    expect(left.relative).toEqual([{ point: 'cat', to: 'otherHand', v: [-8, 0, 5] }])
    expect(right.thr).toEqual([7, 0, 100])
  })

  it('a later place from the body takes the point back', () => {
    const spec = first(
      doc(
        { select: {}, at: 'throw', ops: [{ op: 'place', v: [8, 0, 0], rel: 'prop' }] },
        place('throw', [7, 0, 100]),
      ),
    )
    expect(spec.events[0][0].relative).toBeUndefined()
  })
})

describe('the library and the doc', () => {
  it('names a position', () => {
    const spec = first(doc({ select: {}, at: 'catch', ops: [{ op: 'place', position: 'across' }] }))
    expect(spec.events[0][0].cat).toEqual([-20, 0, 110])
    expect(spec.events[1][0].cat).toEqual([20, 0, 110])
  })

  it("takes a doc's own defs before the library", () => {
    const d: ChoreoDoc = {
      ...doc({ select: {}, mods: [{ id: 'cascade' }] }),
      defs: { cascade: [place('throw', [1, 2, 3])] },
    }
    expect(first(d).events[0][0].thr).toEqual([1, 2, 3])
  })

  it('says what it could not apply', () => {
    expect(first(doc({ select: {}, mods: [{ id: 'nope' }] })).problems).toEqual([
      'unknown entry: nope',
    ])
  })

  it('a multiplex style per throw', () => {
    const d = docFromSettings(
      { styles: { overrides: { '0.1': { multiplex: 'side' } } } },
      MULTIPLEX_34_1.fullPeriod,
    )
    const spec = compileChoreo(d, MULTIPLEX_34_1, {})
    const e = spec.events[0].find((x) => x.beat === 0)!
    expect(e.multiplex).toEqual(['stacked', 'side'])
  })

  it('a movement slot by slot, without a pattern', () => {
    const m = movementOfDoc(doc({ select: {}, mods: [{ id: 'cascade' }] }), STYLE)
    expect(m.period).toBe(2)
    expect(m.events[1][0]).toEqual({
      thr: [-7, 0, 100],
      cat: [-33, 0, 100],
      carryVia: [],
      emptyVia: [],
    })
  })
})

describe('the movement slot an event is moved by', () => {
  // a movement of `slots` events a hand, its points told apart by nothing but slot
  const movement = (slots: number): EventChoreo => ({
    period: slots * 2,
    events: [0, 1].map(() =>
      Array.from({ length: slots }, () => ({
        thr: [0, 0, 100] as Vec3,
        cat: [20, 0, 100] as Vec3,
        carryVia: [],
        emptyVia: [],
      })),
    ),
  })

  it('is the one slot of a movement every event shares', () => {
    for (const beat of [0, 2, 4, 6]) expect(choreoSlotOf(movement(1), P531, 0, beat)).toBe(0)
  })

  it("counts a hand's events on an async pattern, round the movement's slots", () => {
    expect([0, 2, 4, 6].map((b) => choreoSlotOf(movement(3), P531, 0, b))).toEqual([0, 1, 2, 0])
    expect([1, 3, 5, 7].map((b) => choreoSlotOf(movement(3), P531, 1, b))).toEqual([0, 1, 2, 0])
  })

  it("counts the left hand's sync throws on the odd beat after them", () => {
    // both hands throw on beats 0 and 4, the right hand on 2 and 6 too
    expect(choreoSlotOf(movement(4), CROSSING_4X, 0, 2)).toBe(1)
    expect(choreoSlotOf(movement(4), CROSSING_4X, 1, 4)).toBe(2)
  })
})
