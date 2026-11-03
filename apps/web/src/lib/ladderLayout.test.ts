import { describe, expect, it } from 'vitest'
import { draftLadder } from './ladderDraft'
import { BEAT_WIDTH, layoutLadder, lineOf, MARGIN, xOfBeat } from './ladderLayout'
import { ladder531, ladder741Full, ladderMultiplex, ladderSync } from './ladderExamples'

describe('layoutLadder', () => {
  it('puts every hand on one axis with one row per juggler', () => {
    const layout = layoutLadder(ladder531, 1)
    expect(layout.lines).toBe(1)
    expect(layout.throws.every((t) => t.shape === 'arc-above')).toBe(true)
    expect(new Set(layout.nodes.map((n) => n.line))).toEqual(new Set([0]))
  })

  it('gives each hand a row, crossing throws between them and the rest over or under their row', () => {
    const layout = layoutLadder(ladder741Full, 2)
    expect(layout.lines).toBe(2)
    expect(layout.lineY[1]).toBeGreaterThan(layout.lineY[0])
    for (const p of layout.throws) {
      const odd = p.throw.height % 2 === 1
      expect(p.shape === 'cross').toBe(odd)
      if (!odd) expect(p.shape).toBe(p.throw.hand === 0 ? 'arc-above' : 'arc-below')
      expect(p.from.x).toBe(xOfBeat(p.throw.beat))
      expect(p.to.x).toBe(xOfBeat(p.throw.beat + p.throw.height))
    }
  })

  it('makes room above the right row for its arcs and below the left row for its', () => {
    const layout = layoutLadder(ladder741Full, 2)
    expect(layout.lineY[0]).toBeGreaterThan(30)
    expect(layout.height).toBeGreaterThan(layout.lineY[1])
  })

  it('has a node where a hand throws, and ghosts where a throw lands past the end', () => {
    const layout = layoutLadder(ladder531, 2)
    const real = layout.nodes.filter((n) => !n.ghost)
    expect(real).toHaveLength(ladder531.beats)
    // async: the hands take turns
    for (const n of real) expect(n.line).toBe(n.beat % 2)
    const ghosts = layout.nodes.filter((n) => n.ghost)
    expect(ghosts.map((n) => n.beat)).toEqual([6, 7, 8])
    expect(layout.width).toBeGreaterThanOrEqual(MARGIN * 2 + 8 * BEAT_WIDTH)
  })

  it('has both hands throw together on every other beat of a sync pattern', () => {
    const layout = layoutLadder(ladderSync, 2)
    const first = layout.nodes.filter((n) => n.beat === 0 && !n.ghost)
    expect(first.map((n) => n.line)).toEqual([0, 1])
    expect(layout.nodes.some((n) => n.beat === 1 && !n.ghost)).toBe(false)
  })

  it('keeps the throws of a multiplex apart, two from one hand on the same beat', () => {
    const layout = layoutLadder(ladderMultiplex, 2)
    const together = layout.throws.filter((p) => p.throw.beat === 0 && p.throw.hand === 0)
    expect(together).toHaveLength(2)
    // one node serves both
    expect(layout.nodes.filter((n) => n.beat === 0 && n.line === 0)).toHaveLength(1)
  })

  it('draws a throw at the height it is animated to', () => {
    const layout = layoutLadder(ladder531, 1, { heightOf: (t) => t.height + 0.5 })
    expect(layout.throws[0].to.x).toBe(xOfBeat(5.5))
  })

  it('numbers the rows of several jugglers by hand', () => {
    expect(lineOf(3, 2)).toBe(3)
    expect(lineOf(3, 1)).toBe(1)
  })
})

describe('draftLadder', () => {
  it('agrees with the Go ladder on everything but the props', () => {
    const draft = draftLadder([5, 3, 1], 6)
    expect(draft.draft).toBe(true)
    const withoutProp = (ts: typeof draft.throws) => ts.map((t) => ({ ...t, prop: 0 }))
    expect(withoutProp(draft.throws)).toEqual(withoutProp(ladder531.throws))
    expect(draft.orbits).toBe(ladder531.orbits)
    expect(draft.span).toBe(ladder531.span)
  })

  it('draws a pattern that is not a siteswap, its clashing throws in the same orbit as they land', () => {
    const draft = draftLadder([7, 7, 6])
    expect(draft.throws).toHaveLength(3)
    expect(layoutLadder(draft, 1).throws).toHaveLength(3)
  })

  it('leaves out a gap and numbers the orbits of the throws from 0', () => {
    const draft = draftLadder([4, 0, 2], 3)
    expect(draft.throws.map((t) => t.beat)).toEqual([0, 2])
    expect(Math.min(...draft.throws.map((t) => t.orbit))).toBe(0)
  })
})
