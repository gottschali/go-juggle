import { buildSim, simInputFromLadder, type Rule } from '@gojuggle/animator-core'
import { docOf, specFor, type MotionSettings } from '@gojuggle/animator-presets'
import { describe, expect, it } from 'vitest'
import { fetchLadder } from '../api/siteswap'
import { addressOf, eventsTouchedBy, inspectEvent, isAt } from './eventInspect'
import { timelineFromSim } from './eventTimeline'

const inspect = async (pattern: string, rules: Rule[]) => {
  const input = simInputFromLadder(await fetchLadder(pattern, 'full'))
  const motion: MotionSettings = { preset: 'cascade', rules }
  const spec = specFor(input, motion)
  const { sim } = buildSim(input, { dwellBeats: 1.3, spec, tempo: 4 })
  const tl = timelineFromSim(sim, input)
  const picked = tl.events.find((e) => e.lane === 0 && e.at !== null && e.label === '5')!
  const doc = docOf(motion, input.fullPeriod)
  return {
    input,
    spec,
    e: inspectEvent(picked, { sim, input, spec, doc, trickRules: rules.length })!,
  }
}

describe('the event inspector', () => {
  it('says what an event throws and catches, and what set each value', async () => {
    const { e } = await inspect('531', [
      { select: { height: 5 }, at: 'throw', ops: [{ op: 'offset', v: [0, 0, 10] }] },
    ])
    expect(e.makes).toBe('5')
    expect(e.catches).toBe('1')
    const throwAt = e.values.find((v) => v.label === 'Throw')!
    expect(throwAt.from).toMatch(/moved by trick rule 1/)
    expect(throwAt.own).toBe(true)
    const catchAt = e.values.find((v) => v.label === 'Catch')!
    expect(catchAt.from).toMatch(/preset$/)
    expect(catchAt.own).toBe(false)
  })

  it('offers selectors that pick this event, this hand’s such throws, or every one', async () => {
    const { e, input } = await inspect('531', [])
    const [one, hand, all] = e.scopes
    expect(hand.select).toEqual({ hand: 0, height: 5, crossing: true })
    expect(all.select).toEqual({ height: 5, crossing: true })
    // a rule on "this event only" moves this event and no other
    const moved = specFor(input, {
      preset: 'cascade',
      rules: [{ select: one.select, at: 'throw', ops: [{ op: 'offset', v: [0, 0, 10] }] }],
    })
    const changed = moved.events.flat().filter((r) => r.thr[2] > 100)
    expect(changed.map((r) => r.beat)).toEqual([e.beat])
  })

  it('lights the events a rule touches, and none for a rule that picks nothing', async () => {
    const input = simInputFromLadder(await fetchLadder('531', 'full'))
    const rules: Rule[] = [
      { select: { height: 5 }, at: 'throw', ops: [{ op: 'offset', v: [0, 0, 10] }] },
      { select: { height: 7 }, at: 'throw', ops: [{ op: 'offset', v: [0, 0, 10] }] },
    ]
    const motion: MotionSettings = { preset: 'cascade', rules }
    const spec = specFor(input, motion)
    const { sim } = buildSim(input, { dwellBeats: 1.3, spec, tempo: 4 })
    const tl = timelineFromSim(sim, input)
    const ctx = { sim, spec, doc: docOf(motion, input.fullPeriod), trickRules: rules.length }
    const fives = tl.events.filter((e) => e.label === '5').map((e) => e.id)
    const lit = eventsTouchedBy(0, tl.events, ctx)
    expect(fives.length).toBeGreaterThan(0)
    expect(tl.events.filter((e) => lit.has(e.id)).map((e) => e.id)).toEqual(fives)
    expect(eventsTouchedBy(1, tl.events, ctx).size).toBe(0)
  })

  it('addresses an event so a remark finds it again', async () => {
    const input = simInputFromLadder(await fetchLadder('531', 'full'))
    const spec = specFor(input, { preset: 'cascade' })
    const { sim } = buildSim(input, { dwellBeats: 1.3, spec, tempo: 4 })
    const tl = timelineFromSim(sim, input)
    const five = tl.events.find((e) => e.lane === 0 && e.label === '5')!
    const at = addressOf(five, { sim, spec })!
    const ctx = { sim, spec }
    expect(tl.events.filter((e) => isAt(e, at, ctx)).map((e) => e.label)).toEqual(
      tl.events.filter((e) => e.lane === 0 && e.label === '5').map((e) => e.label),
    )
  })
})
