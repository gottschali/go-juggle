import { describe, expect, it } from 'vitest'
import type { Ladder } from '../api/types'
import { causedBeat, layoutCausal } from './causalLayout'
import { draftLadder } from './ladderDraft'
import {
  ladder531,
  ladderPassingZip,
  ladderSync,
  ladderThreeCount,
} from '../../.storybook/ladder-examples'

const polyrhythm: Ladder = {
  notation: '({444},{66})',
  jugglers: 1,
  props: 4,
  orbits: 3,
  period: 6,
  step: 6,
  unit: 1,
  span: 6,
  full_period: 12,
  beats: 6,
  throws: [
    { beat: 0, hand: 0, height: 4, to: 0, prop: 0, orbit: 0, label: '4' },
    { beat: 0, hand: 1, height: 6, to: 1, prop: 1, orbit: 1, label: '6' },
    { beat: 2, hand: 0, height: 4, to: 0, prop: 2, orbit: 0, label: '4' },
    { beat: 3, hand: 1, height: 6, to: 1, prop: 3, orbit: 2, label: '6' },
    { beat: 4, hand: 0, height: 4, to: 0, prop: 0, orbit: 0, label: '4' },
  ],
  incoming: [],
}

describe('causedBeat', () => {
  it('points an async throw of height h to beat b + h - 2', () => {
    // 5 from the right on beat 0 lands in the left on beat 5
    expect(causedBeat(ladder531, 1, 5)).toBe(3)
    // a 1 lands in the other hand on the next beat: it causes the throw before it
    expect(causedBeat(ladder531, 1, 3)).toBe(1)
  })

  it('reads a polyrhythm hand’s own rhythm off its throws', () => {
    // ({444},{66}): the right hand throws every 2 beats, the left every 3
    expect(causedBeat(polyrhythm, 0, 4)).toBe(2)
    expect(causedBeat(polyrhythm, 1, 6)).toBe(3)
  })

  it('points a sync throw to the even beat before it lands', () => {
    expect(causedBeat(ladderSync, 0, 4)).toBe(2)
    expect(causedBeat(ladderSync, 0, 2)).toBe(0)
  })
})

describe('layoutCausal', () => {
  it('has one row per juggler and a node per beat the hands throw on', () => {
    const layout = layoutCausal(ladderThreeCount)
    expect(layout.rowY).toHaveLength(2)
    const real = layout.nodes.filter((n) => !n.ghost)
    expect(real).toHaveLength(ladderThreeCount.beats * 2)
    for (const n of real) expect(n.at.y).toBe(layout.rowY[n.juggler])
  })

  it('draws a pass between the rows and a self along its row', () => {
    const layout = layoutCausal(ladderThreeCount)
    for (const a of layout.arrows) {
      const passes = Math.floor(a.throw.hand / 2) !== Math.floor(a.throw.to / 2)
      expect(a.kind).toBe(passes ? 'pass' : 'forward')
      expect(a.target.beat).toBe(a.throw.beat + 1)
    }
  })

  it('points a 1 back a beat and a 2 to itself', () => {
    const zips = layoutCausal(ladderPassingZip).arrows.filter((a) => a.throw.height === 1)
    expect(zips.length).toBeGreaterThan(0)
    for (const a of zips) {
      expect(a.kind).toBe('back')
      expect(a.target.beat).toBe(a.throw.beat - 1)
    }
    const holds = layoutCausal(ladderSync).arrows.filter(
      (a) => a.throw.height === 2 && a.throw.to === a.throw.hand,
    )
    for (const a of holds) expect(a.kind).toBe('hold')
  })

  it('shows the beats an arrow points to outside those drawn as ghosts', () => {
    const layout = layoutCausal(ladder531)
    const ghosts = layout.nodes.filter((n) => n.ghost).map((n) => n.beat)
    // the 5 on beat 3 causes beat 6; the 1 on beat 0 would cause beat -1, but 531 starts with a 5
    expect(ghosts).toContain(6)
    expect(ghosts.every((b) => b < 0 || b >= ladder531.beats)).toBe(true)
  })

  it('draws every beat out to the farthest arrow, a ghost throwing what its beat of the period does', () => {
    // 966: the 9 on beat 0 causes beat 7, past the three beats drawn
    const layout = layoutCausal(draftLadder([9, 6, 6]))
    expect(layout.nodes.map((n) => n.beat)).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    for (const n of layout.nodes.filter((n) => n.ghost))
      expect(n.throws.map((t) => t.height)).toEqual([[9, 6, 6][n.beat % 3]])
  })

  it('lets an endless diagram run off its edges instead of adding ghosts', () => {
    const layout = layoutCausal(ladder531, { endless: true })
    expect(layout.nodes.some((n) => n.ghost)).toBe(false)
    expect(layout.arrows.some((a) => a.incoming)).toBe(true)
  })

  it('draws a polyrhythm’s hands apart, as they throw on the same beat', () => {
    const first = layoutCausal(polyrhythm).nodes.filter((n) => n.beat === 0)
    expect(first.map((n) => n.hand)).toEqual([0, 1])
    expect(first[0].at.y).toBeLessThan(first[1].at.y)
  })

  it('stacks a sync juggler’s hands, the right above the left', () => {
    const layout = layoutCausal(ladderSync)
    const first = layout.nodes.filter((n) => n.beat === 0)
    expect(first.map((n) => n.hand)).toEqual([0, 1])
    expect(first[0].at.y).toBeLessThan(first[1].at.y)
  })
})
