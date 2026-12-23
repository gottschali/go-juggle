import { buildSim, simInputFromLadder } from '@gojuggle/animator-core'
import { specFor } from '@gojuggle/animator-presets'
import { describe, expect, it } from 'vitest'
import { fetchLadder } from '../api/siteswap'
import { eventAt, throwsRepeat, timelineFromSim } from './eventTimeline'

const model = async (pattern: string) => {
  const input = simInputFromLadder(await fetchLadder(pattern, 'full'))
  const { sim } = buildSim(input, { dwellBeats: 1.3, spec: specFor(input, {}), tempo: 4 })
  return { sim, m: timelineFromSim(sim, input) }
}

describe('the event timeline', () => {
  it("lays one loop's holds out by hand, each labelled with its throw", async () => {
    const { sim, m } = await model('3')
    // until the hands and the throws repeat, which the animation's loop is a multiple of
    expect(sim.loop.len % m.length).toBe(0)
    expect(m.length).toBeLessThan(sim.loop.len)
    expect(m.lanes.map((l) => l.label)).toEqual(['Right', 'Left'])
    // a throw every other beat in each hand, the loop's start and end split
    const thrown = m.events.filter((e) => e.at !== null)
    expect(thrown).toHaveLength(m.length)
    expect(new Set(thrown.map((e) => e.label))).toEqual(new Set(['3']))
    for (const e of m.events) {
      expect(e.end).toBeGreaterThan(e.start)
      expect(e.start).toBeGreaterThanOrEqual(0)
      expect(e.end).toBeLessThanOrEqual(m.length)
    }
  })

  it('writes sync crossings with an x, a multiplex in brackets, a held 2 on to the next catch', async () => {
    const box = (await model('(4,2x)(2x,4)')).m
    expect(new Set(box.events.map((e) => e.label))).toEqual(new Set(['4', '2x']))
    const mx = (await model('[43]23')).m
    expect(mx.events.some((e) => e.label === '[43]')).toBe(true)
    const held = (await model('42')).m
    // the 2 is held: its hand holds on past its throw beat, a block with no throw of its own
    expect(held.events.some((e) => e.lane === 1 && e.label === '' && e.at === null)).toBe(true)
  })

  it('links each throw to the hold that catches it, a held 2 not thrown', async () => {
    const { m } = await model('3')
    const ids = new Set(m.events.map((e) => e.id))
    expect(m.flights).toHaveLength(m.events.filter((e) => e.at !== null).length)
    for (const f of m.flights) {
      expect(f.to).not.toBe(f.from)
      expect(f.catchAt - f.at).toBeCloseTo(3 - 1.3)
      expect(ids.has(f.thrownBy) && ids.has(f.caughtBy)).toBe(true)
    }
    const mx = (await model('[43]23')).m
    const multiplex = mx.events.find((e) => e.label === '[43]')!
    expect(mx.flights.filter((f) => f.thrownBy === multiplex.id)).toHaveLength(2)
    const held = (await model('42')).m
    expect(held.flights.every((f) => f.catchAt - f.at > 2)).toBe(true)
  })

  it('finds the event a moment falls in', async () => {
    const { m } = await model('3')
    const e = m.events.find((x) => x.lane === 0 && x.at !== null)!
    expect(eventAt(m, 0, (e.start + e.end) / 2)?.id).toBe(e.id)
  })
})

describe('the timeline folded to the beats its holds repeat in', () => {
  it('shows [35]1231 over its 10 beats, not the 30 its props take to come back', async () => {
    const input = simInputFromLadder(await fetchLadder('[35]1231', 'full'))
    expect(input.fullPeriod).toBe(30)
    expect(throwsRepeat(input)).toBe(10)
  })

  it('leaves a pattern whose throws only repeat with its props as it is', async () => {
    const input = simInputFromLadder(await fetchLadder('531', 'full'))
    expect(throwsRepeat(input)).toBe(input.fullPeriod)
  })
})
