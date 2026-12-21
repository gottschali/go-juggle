import { buildSim, compileChoreo, type ResolvedEvent, type Rule } from '@gojuggle/animator-core'
import { describe, expect, it } from 'vitest'
import { docOf, LIBRARY, specFor } from './library'
import { MOVES, POSITIONS, RAISED_CM } from './moves'
import { PATTERNS } from './testPatterns'

const P531 = PATTERNS['531']

describe('moves', () => {
  it.each(Object.keys(MOVES))('%s applies on the 5s of 531 without a problem', (id) => {
    const rules = [{ select: { height: 5 }, mods: [{ id }] }]
    const spec = specFor(P531, { preset: 'cascade', rules })
    expect(spec.problems).toEqual([])
    const { sim } = buildSim(P531, { dwellBeats: 1.3, spec, tempo: 4 })
    expect(sim.ballSegs.length).toBeGreaterThan(0)
  })

  it('crossunder throws from across, the arm under, only on the throws it selects', () => {
    const spec = specFor(P531, {
      preset: 'cascade',
      rules: [{ select: { height: 5 }, mods: [{ id: 'crossunder' }] }],
    })
    // 531 on its first beat: the right hand throws the 5
    const five = spec.events[0].find((e) => e.beat === 0)!
    const three = spec.events[1].find((e) => e.beat === 1)!
    expect(five.thr[0]).toBe(POSITIONS.across.v[0])
    expect(five.elbow).toBe('under')
    expect(three.thr[0]).toBe(-7)
    expect(three.elbow).toBeUndefined()
  })

  it('circle round a prop and hand-over measure their points from what moves', () => {
    const spec = specFor(P531, {
      preset: 'cascade',
      rules: [
        { select: { height: 5 }, mods: [{ id: 'circleround', params: { radius: 10 } }] },
        { select: { height: 3 }, mods: [{ id: 'handover' }] },
      ],
    })
    const five = spec.events[0].find((e) => e.beat === 0)!
    const three = spec.events[1].find((e) => e.beat === 1)!
    expect(five.relative?.every((r) => r.point === 'emptyVia' && r.to === 'otherProp')).toBe(true)
    expect(five.relative?.length).toBe(five.emptyVia.length)
    // 6 cm out from the other hand, on the left hand's side
    expect(three.relative).toEqual([{ point: 'cat', to: 'otherHand', v: [-6, 0, 0] }])
  })

  it('slam throws from above the shoulder, palm down', () => {
    const plain = specFor(P531, { preset: 'cascade' }).events[0][0]
    const slam = specFor(P531, {
      preset: 'cascade',
      rules: [{ select: { hand: 0 }, mods: [{ id: 'slam' }] }],
    }).events[0][0]
    expect(slam.thr[2] - plain.thr[2]).toBe(RAISED_CM)
    expect(slam.throwPose).toBe('claw')
    // where the movement already has it high, only the hand turns
    const low = specFor(P531, {
      preset: 'cascade',
      rules: [{ select: { hand: 0 }, mods: [{ id: 'slam', params: { raise: 0 } }] }],
    }).events[0][0]
    expect(low.thr).toEqual(plain.thr)
    expect(low.throwPose).toBe('claw')
  })

  it('a circle loops the carry, its way and size as asked', () => {
    const loop = (params: Record<string, string | number>) =>
      specFor(P531, {
        preset: 'cascade',
        rules: [{ select: { hand: 0 }, mods: [{ id: 'circle', params }] }],
      }).events[0][0]
    expect(loop({}).carryVia).toHaveLength(4)
    expect(Math.max(...loop({ radius: 20 }).carryVia.map((p) => p[2]))).toBeGreaterThan(
      Math.max(...loop({}).carryVia.map((p) => p[2])),
    )
    expect(loop({ during: 'empty' }).emptyVia).toHaveLength(4)
    expect(loop({ turn: 'inward' }).carryVia[0][0]).toBeGreaterThan(loop({}).carryVia[0][0])
  })

  describe("the style's ways follow the ends a move changes", () => {
    const P3 = PATTERNS['3']
    // the right hand's events of 3 with a move on the throws of prop 0, the first of them
    const right = (rules: Rule[] = [], modifiers: string[] = []) =>
      specFor(P3, { preset: 'cascade', rules, modifiers }).events[0]
    const plain = right()
    const via = (e: ResolvedEvent) => e.emptyVia[0]

    it('an outside throw keeps the catch, and the hand follows through above it', () => {
      const [tennis, , before] = right([{ select: { prop: 0 }, mods: [{ id: 'overthetop' }] }])
      expect(tennis.cat).toEqual(plain[0].cat)
      expect(tennis.thr).toEqual(POSITIONS.outer.v)
      // out past the throw and the next catch, and above both
      expect(via(tennis)[0]).toBeGreaterThan(tennis.thr[0])
      expect(via(tennis)[2]).toBeGreaterThan(tennis.thr[2])
      expect(via(before)).toEqual(via(plain[2]))
    })

    it('a reverse throw on one prop turns the ways round it too', () => {
      const [reversed, , before] = right([{ select: { prop: 0 }, mods: [{ id: 'outside' }] }])
      // up from the outside throw and back onto the outside catch after it
      expect(via(reversed)[0]).toBeGreaterThan(plain[0].cat[0])
      // and from the inside throw before it up onto the inside catch
      expect(via(before)[0]).toBeLessThan(plain[0].cat[0] / 2)
      expect(via(before)[2]).toBe(via(plain[2])[2])
    })

    it('a reverse of the whole trick leaves them as the style has them', () => {
      expect(right([], ['reverse']).map(via)).toEqual(plain.map(via))
    })
  })

  it('come after the movement, the modifiers and the styles, so they win', () => {
    const doc = docOf(
      {
        preset: 'cascade',
        modifiers: ['inverted'],
        rules: [{ select: { hand: 1 }, mods: [{ id: 'slam' }] }],
      },
      P531.fullPeriod,
    )
    const e = compileChoreo(doc, P531, LIBRARY).events[1][0]
    expect(e.throwPose).toBe('claw')
    expect(e.catchPose).toBe('inverted')
  })
})
