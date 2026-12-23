import {
  expandChoreo,
  simInputFromLadder,
  slotTimes,
  type EventChoreo,
  type Rule,
  type Vec3,
} from '@gojuggle/animator-core'
import { withChoreoPoint } from '@gojuggle/animator-react'
import { docOf, movementOf, specFor, type MotionSettings } from '@gojuggle/animator-presets'
import { describe, expect, it } from 'vitest'
import { fetchLadder } from '../api/siteswap'
import { editorHandles, moveHandle, withPlayedVia } from './editorHandles'

// Al's Slide: the crossing 2s caught across, at the shoulder, by a move
const HIGH_CATCH: Rule = {
  select: { caught: { height: 2, crossing: true } },
  at: 'catch',
  ops: [{ op: 'place', position: 'acrosshigh' }],
}

const setUp = async () => {
  const input = simInputFromLadder(await fetchLadder('(4x,2x)(2,4x)*', 'full'))
  // the cascade's movement, a slot for each event
  const doc = expandChoreo(movementOf({ preset: 'cascade' }), input.fullPeriod)
  const motionOf = (d: EventChoreo, r: Rule[]): MotionSettings => ({ choreo: d, rules: r })
  const played = (d: EventChoreo, r: Rule[]) => specFor(input, motionOf(d, r))
  const handles = (
    d: EventChoreo,
    r: Rule[],
    focus: { hand: number; beat: number } | null = null,
  ) =>
    editorHandles(
      d,
      played(d, r),
      input,
      r,
      docOf(motionOf(d, r), input.fullPeriod).rules.length,
      focus,
    )
  return { input, doc, played, handles }
}

const near = (a: Vec3, b: Vec3) => a.forEach((c, i) => expect(c).toBeCloseTo(b[i], 6))

describe('the editor handles where the animation has the points', () => {
  it("gives a move's own catch a handle where it plays, for each hand", async () => {
    const { doc, handles } = await setUp()
    const caught = handles(doc, [HIGH_CATCH]).filter((h) => h.target.kind === 'rule')
    expect(caught.map((h) => [h.hand, h.kind, h.pos])).toEqual([
      [0, 'cat', [-20, 0, 135]],
      [1, 'cat', [20, 0, 135]],
    ])
  })

  it('rewrites the move when its catch is dragged, in the hand’s frame', async () => {
    const { doc, handles } = await setUp()
    const left = handles(doc, [HIGH_CATCH]).find((h) => h.target.kind === 'rule' && h.hand === 1)!
    const next = moveHandle(left, [20, 0, 155], doc, [HIGH_CATCH], withChoreoPoint)
    expect(next).toEqual({ rules: [{ ...HIGH_CATCH, ops: [{ op: 'place', v: [-20, 0, 155] }] }] })
  })

  it('shows a picked event’s points alone', async () => {
    const { doc, handles, played } = await setUp()
    const e = played(doc, [HIGH_CATCH]).events[0].find((x) => x.from.cat?.[0] !== 0)!
    const shown = handles(doc, [HIGH_CATCH], { hand: 0, beat: e.beat })
    expect(new Set(shown.map((h) => h.hand))).toEqual(new Set([0]))
    expect(shown.filter((h) => h.kind === 'cat')).toHaveLength(1)
    expect(shown.find((h) => h.kind === 'cat')!.target.kind).toBe('rule')
  })
})

describe('a point added where the animation passes', () => {
  it('plays where it was put, on a hold whose catch a move shifted', async () => {
    const { doc, played } = await setUp()
    const spec = played(doc, [HIGH_CATCH])
    const i = spec.events[0].findIndex((x) => x.from.cat?.[0] !== 0)
    const e = spec.events[0][i]
    // the movement's slot of that event: the one whose catch the move replaced
    const slot = doc.events[0].findIndex((_, s) => s === (e.beat / 2) % doc.events[0].length)
    const stored = doc.events[0][slot]
    const pos: Vec3 = [-20, 0, 100]
    const { index, vias, times } = withPlayedVia(
      pos,
      0.5,
      stored.carryVia,
      slotTimes(doc.events[0], slot).carryT ?? [],
      { from: stored.cat, to: stored.thr },
      { from: e.cat, to: e.thr },
    )
    const next: EventChoreo = {
      ...doc,
      events: doc.events.map((hs, h) =>
        h ? hs : hs.map((x, k) => (k === slot ? { ...x, carryVia: vias, carryT: times } : x)),
      ),
    }
    near(played(next, [HIGH_CATCH]).events[0][i].carryVia[index], pos)
  })

  it('keeps the points already there where they played', async () => {
    const { doc, played } = await setUp()
    const spec = played(doc, [HIGH_CATCH])
    const i = spec.events[0].findIndex((x) => x.from.cat?.[0] !== 0)
    const e = spec.events[0][i]
    const slot = (e.beat / 2) % doc.events[0].length
    const add = (d: EventChoreo, pos: Vec3, t: number) => {
      const s = played(d, [HIGH_CATCH]).events[0][i]
      const stored = d.events[0][slot]
      const { vias, times } = withPlayedVia(
        pos,
        t,
        stored.carryVia,
        slotTimes(d.events[0], slot).carryT ?? [],
        { from: stored.cat, to: stored.thr },
        { from: s.cat, to: s.thr },
      )
      return {
        ...d,
        events: d.events.map((hs, h) =>
          h ? hs : hs.map((x, k) => (k === slot ? { ...x, carryVia: vias, carryT: times } : x)),
        ),
      }
    }
    const once = add(doc, [-20, 0, 100], 0.4)
    const twice = add(once, [0, 0, 95], 0.7)
    const vias = played(twice, [HIGH_CATCH]).events[0][i].carryVia
    expect(vias).toHaveLength(2)
    near(vias[0], [-20, 0, 100])
    near(vias[1], [0, 0, 95])
  })
})
