import { describe, expect, it } from 'vitest'
import { draftLadder } from './ladderDraft'
import { BEAT_WIDTH, layoutCircle, layoutLadder, MARGIN, stateAt } from './ladderLayout'
import {
  ladder531,
  ladder741Full,
  ladderMultiplex,
  ladderSync,
} from '../../.storybook/ladder-examples'

const xOfBeat = (beat: number) => MARGIN + beat * BEAT_WIDTH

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
    // one node serves both, and says how many props it has
    const nodes = layout.nodes.filter((n) => n.beat === 0 && n.line === 0)
    expect(nodes).toHaveLength(1)
    expect(nodes[0].props).toBe(2)
    expect(nodes[0].throws).toHaveLength(2)
    // but the two throws leave a little apart, so there are two to see
    const [a, b] = together
    expect(a.from.x).not.toBe(b.from.x)
    expect(Math.abs(a.from.x - b.from.x)).toBeLessThan(BEAT_WIDTH / 2)
  })

  it('counts a single prop as one, so only a multiplex is marked', () => {
    expect(layoutLadder(ladder531, 2).nodes.every((n) => n.props <= 1)).toBe(true)
    expect(layoutLadder(ladderMultiplex, 2).nodes.some((n) => n.props > 1)).toBe(true)
  })

  it('draws a throw at the height it is animated to', () => {
    const layout = layoutLadder(ladder531, 1, { heightOf: (t) => t.height + 0.5 })
    expect(layout.throws[0].to.x).toBe(xOfBeat(5.5))
  })

  it('keeps the width and ruler fixed while the left hand slides', () => {
    const model = draftLadder([0, 12])
    const start = layoutLadder(model, 2, { slide: { hand: 1, progress: 0 } })
    const moving = layoutLadder(model, 2, { slide: { hand: 1, progress: 2 / 750 } })
    const end = layoutLadder(model, 2, { slide: { hand: 1, progress: 1 } })

    expect(moving.width).toBe(start.width)
    expect(end.width).toBe(start.width)
    expect(moving.ruler).toEqual(start.ruler)
    expect(end.ruler).toEqual(start.ruler)
    expect(start.nodes.find((n) => n.beat === 13 && n.line === 1)?.at.x).toBe(xOfBeat(13))
    expect(end.nodes.find((n) => n.beat === 13 && n.line === 1)?.at.x).toBe(xOfBeat(12))
  })

  it('marks distant landings without filling the intervening beats with ticks', () => {
    const model = draftLadder([101, 0])
    const layout = layoutLadder(model, 2, { slide: { hand: 1, progress: 1 } })

    expect(layout.ruler?.map((tick) => tick.beat)).toEqual([0, 1, 100, 101])
  })
})

describe('layoutLadder, endless', () => {
  const layout = layoutLadder(ladder531, 2, { endless: true })

  it('brings in the throws made before the first beat from the left edge', () => {
    const incoming = layout.throws.filter((p) => p.incoming)
    expect(incoming).toHaveLength(ladder531.incoming.length)
    expect(incoming.length).toBeGreaterThan(0)
    for (const p of incoming) {
      expect(p.from.x).toBeLessThan(MARGIN)
      expect(p.to.x).toBeGreaterThanOrEqual(MARGIN)
    }
  })

  it('has no ghost beats, the throws running on past the last beat instead', () => {
    expect(layout.nodes.every((n) => !n.ghost && n.beat >= 0 && n.beat < ladder531.beats)).toBe(
      true,
    )
    // the throws are not what makes it wide, as they are with ghost beats
    expect(layout.width).toBe(Math.max(300, MARGIN * 2 + (ladder531.beats - 1) * BEAT_WIDTH))
    expect(layoutLadder(ladder531, 2).width).toBeGreaterThan(layout.width)
    const past = layout.throws.filter((p) => p.to.x > layout.width)
    expect(past.length).toBeGreaterThan(0)
  })

  it('draws none of it when it is not asked to', () => {
    expect(layoutLadder(ladder531, 2).throws.some((p) => p.incoming)).toBe(false)
  })
})

describe('layoutCircle', () => {
  it('puts the beats once round, a throw past the last landing on the first again', () => {
    const layout = layoutCircle(draftLadder([5, 3, 1]), 1)
    expect(layout.nodes.map((n) => n.beat)).toEqual([0, 1, 2])
    expect(layout.rings).toHaveLength(1)
    // 5 from beat 0 lands on beat 2, 3 from beat 1 on beat 1, 1 from beat 2 on beat 0
    expect(layout.throws).toHaveLength(3)
    expect(layout.throws.every((t) => t.head !== null)).toBe(false)
    const at = (beat: number) => layout.nodes.find((n) => n.beat === beat)!.at
    expect(layout.throws[0].path.startsWith(`M ${at(0).x} ${at(0).y}`)).toBe(true)
    expect(layout.throws[0].path.endsWith(`${at(2).x} ${at(2).y}`)).toBe(true)
    expect(layout.throws[2].path.endsWith(`${at(0).x} ${at(0).y}`)).toBe(true)
  })

  it('writes every height thrown from a node of a multiplex', () => {
    const layout = layoutCircle(ladderMultiplex, 1)
    const first = layout.nodes.find((n) => n.beat === 0)!
    expect(first.throws.map((t) => t.height).sort()).toEqual([3, 4])
    expect(first.props).toBe(2)
  })

  it('draws a throw that lands where it left as a loop, with no arrow head', () => {
    const layout = layoutCircle(draftLadder([3]), 1)
    expect(layout.throws).toHaveLength(1)
    expect(layout.throws[0].head).toBeNull()
    expect(layout.throws[0].path).toContain('C')
  })

  it('gives each hand a ring, the right hand outside, without adding beats the throws cross to', () => {
    const layout = layoutCircle(ladder531, 2)
    expect(layout.rings).toHaveLength(2)
    expect(layout.rings[0]).toBeGreaterThan(layout.rings[1])
    expect(layout.nodes).toHaveLength(ladder531.beats)
    for (const n of layout.nodes) expect(n.line).toBe(n.beat % 2)
  })

  it('shrinks the nodes as the beats crowd the ring', () => {
    const few = layoutCircle(draftLadder([5, 3, 1]), 1).nodeRadius
    const many = layoutCircle(draftLadder([5, 3, 1], 30), 1).nodeRadius
    expect(few).toBe(16)
    expect(many).toBeLessThan(few)
  })

  it('moves an arrow with its height while it is animated', () => {
    const still = layoutCircle(draftLadder([5, 3, 1]), 1).throws[0].path
    const moving = layoutCircle(draftLadder([5, 3, 1]), 1, { heightOf: (t) => t.height + 0.5 })
      .throws[0].path
    expect(moving).not.toBe(still)
  })
})

describe('stateAt', () => {
  it('reads the states of a pattern off its throws, as the library lists them', () => {
    // 531: 111, 11001, 1011
    expect(stateAt(ladder531, 0).text).toBe('111')
    expect(stateAt(ladder531, 1).text).toBe('11001')
    expect(stateAt(ladder531, 2).text).toBe('1011')
    expect(stateAt(ladder531, 3).text).toBe('111')
  })

  it('lists the throws in the air at the beat', () => {
    const { inAir } = stateAt(ladder531, 1)
    expect(inAir).toHaveLength(3)
    expect(inAir.every((t) => t.beat < 1 && t.beat + t.height >= 1)).toBe(true)
  })

  it('counts props landing together in a multiplex or a clash', () => {
    expect(stateAt(draftLadder([7, 7, 6]), 2).text).toContain('2')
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

  it('knows the throws still in the air at the first beat, from the beats before it', () => {
    const draft = draftLadder([5, 3, 1])
    expect(draft.incoming.length).toBe(draft.props)
    for (const t of draft.incoming) {
      expect(t.beat).toBeLessThan(0)
      expect(t.beat + t.height).toBeGreaterThanOrEqual(0)
    }
  })

  it('leaves out a gap and numbers the orbits of the throws from 0', () => {
    const draft = draftLadder([4, 0, 2], 3)
    expect(draft.throws.map((t) => t.beat)).toEqual([0, 2])
    expect(Math.min(...draft.throws.map((t) => t.orbit))).toBe(0)
  })
})
