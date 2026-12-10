import { describe, expect, it } from 'vitest'
import type { GraphWalk } from '../api/siteswap'
import {
  canRun,
  DEFAULT_GRAPH_ALGORITHM_OPTIONS as defaults,
  isGraphAlgorithmId,
  keepStatesIn,
  markedStates,
  MAX_RANDOM_WALK_STEPS,
  pickState,
  picksStates,
  walkOverlay,
  type GraphAlgorithmOptions,
} from './graphAlgorithms'
import { makeEdgeId, type StateGraphData } from './siteswapStateGraph'

const edge = (source: string, target: string, label: string) => ({
  id: makeEdgeId(source, target, label),
  source,
  target,
  label,
  meta: { height: Number(label), isSelfLoop: source === target },
})

const graph: StateGraphData = {
  nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
  edges: [edge('a', 'b', '1'), edge('b', 'a', '2'), edge('b', 'c', '3'), edge('c', 'a', '4')],
}

const walkOf = (walk: string[], extra: Partial<GraphWalk> = {}): GraphWalk => ({
  walk,
  throws: walk.slice(1).map(() => '3'),
  closed: walk[0] === walk[walk.length - 1],
  repeated: 0,
  ...extra,
})

const cover: GraphAlgorithmOptions = { ...defaults, algorithm: 'edge-cover' }
const transition: GraphAlgorithmOptions = { ...defaults, algorithm: 'transition' }

describe('canRun', () => {
  it('needs an algorithm', () => {
    expect(canRun(defaults)).toBe(false)
  })
  it('needs nothing more for an edge cover', () => {
    expect(canRun(cover)).toBe(true)
  })
  it('needs what a transition joins', () => {
    expect(canRun(transition)).toBe(false)
    expect(canRun({ ...transition, states: ['a'] })).toBe(true)
    expect(canRun({ ...transition, source: 'patterns', states: ['a'] })).toBe(false)
    expect(canRun({ ...transition, source: 'patterns', patterns: ['3'] })).toBe(true)
  })
})

describe('walkOverlay of part of a walk', () => {
  const walked = walkOf(['a', 'b', 'a', 'b', 'c', 'a'])
  it('shows nothing taken yet at the start', () => {
    const overlay = walkOverlay(walked, graph, 0)
    expect(overlay.highlightEdges).toEqual([])
    expect(overlay.visited).toEqual({ states: ['a'], edges: [] })
  })
  it('points out the last throw and dims the way so far', () => {
    const overlay = walkOverlay(walked, graph, 2)
    expect(overlay.highlightEdges).toEqual([makeEdgeId('b', 'a', '2')])
    expect(overlay.visited.states).toEqual(['a', 'b'])
    expect(overlay.visited.edges).toEqual([makeEdgeId('a', 'b', '1'), makeEdgeId('b', 'a', '2')])
  })
  it('is the whole walk once it is over', () => {
    expect(walkOverlay(walked, graph, 5)).toEqual(walkOverlay(walked, graph))
  })
})

describe('random walk', () => {
  const walkOptions: GraphAlgorithmOptions = { ...defaults, algorithm: 'random-walk' }
  it('needs a sensible number of steps', () => {
    expect(canRun(walkOptions)).toBe(true)
    expect(canRun({ ...walkOptions, steps: 0 })).toBe(false)
    expect(canRun({ ...walkOptions, steps: 2.5 })).toBe(false)
    expect(canRun({ ...walkOptions, steps: MAX_RANDOM_WALK_STEPS + 1 })).toBe(false)
  })
  it('needs no length for a closed walk that goes on until it is back', () => {
    expect(canRun({ ...walkOptions, steps: 0, untilBack: true })).toBe(true)
    expect(canRun({ ...walkOptions, steps: 0, untilBack: true, open: true })).toBe(false)
  })
  it('picks its start state by clicking, open or closed', () => {
    expect(picksStates(walkOptions)).toBe(true)
    expect(picksStates({ ...walkOptions, open: true })).toBe(true)
    expect(pickState(walkOptions, 'a').start).toBe('a')
    expect(pickState({ ...walkOptions, start: 'a' }, 'a').start).toBe('')
  })
  it('marks where the walk starts', () => {
    expect(markedStates({ ...walkOptions, start: 'a' })).toEqual(['a'])
    expect(markedStates(walkOptions)).toEqual([])
    expect(markedStates(walkOptions, walkOf(['x', 'y', 'x']))).toEqual(['x'])
  })
})

describe('isGraphAlgorithmId', () => {
  it('knows the list', () => {
    expect(isGraphAlgorithmId('transition')).toBe(true)
    expect(isGraphAlgorithmId('nope')).toBe(false)
    expect(isGraphAlgorithmId(null)).toBe(false)
  })
})

describe('picking states', () => {
  it('sets and clears a closed walk start', () => {
    const picked = pickState(cover, 'a')
    expect(picked.start).toBe('a')
    expect(pickState(picked, 'a').start).toBe('')
  })
  it('has nothing to pick for an open walk or a transition between patterns', () => {
    expect(picksStates(cover)).toBe(true)
    expect(picksStates({ ...cover, open: true })).toBe(false)
    expect(picksStates(transition)).toBe(true)
    expect(picksStates({ ...transition, source: 'patterns' })).toBe(false)
    expect(picksStates(defaults)).toBe(false)
  })
  it('adds and removes a transition state, keeping the order', () => {
    const picked = pickState(pickState(transition, 'b'), 'a')
    expect(picked.states).toEqual(['b', 'a'])
    expect(pickState(picked, 'b').states).toEqual(['a'])
  })
  it('forgets the states a new graph does not have', () => {
    const kept = keepStatesIn({ ...transition, states: ['a', 'z'], start: 'z' }, graph)
    expect(kept.states).toEqual(['a'])
    expect(kept.start).toBe('')
  })
})

describe('walkOverlay', () => {
  it('points out a whole walk that leaves part of the graph out', () => {
    const overlay = walkOverlay(walkOf(['a', 'b', 'a']), graph)
    expect(overlay.highlightEdges).toEqual([graph.edges[0].id, graph.edges[1].id])
    expect(overlay.visited.states).toEqual(['a', 'b'])
  })
  it('points out what a cover repeats, with the rest drawn dimly', () => {
    const walk = walkOf(['a', 'b', 'a', 'b', 'c', 'a'], { repeated: 1 })
    const overlay = walkOverlay(walk, graph)
    expect(overlay.highlightEdges).toEqual([graph.edges[0].id])
    expect(overlay.visited.edges).toHaveLength(4)
  })
  it('points out all of a walk that takes each edge once', () => {
    const overlay = walkOverlay(walkOf(['a', 'b', 'a']), {
      ...graph,
      edges: graph.edges.slice(0, 2),
    })
    expect(overlay.highlightEdges).toHaveLength(2)
  })
  it('has nothing to point out for a walk without steps', () => {
    expect(walkOverlay(walkOf(['a']), graph).highlightEdges).toEqual([])
  })
})

describe('markedStates', () => {
  it('marks a closed walk start, or where it ended up starting', () => {
    expect(markedStates(cover)).toEqual([])
    expect(markedStates({ ...cover, start: 'b' })).toEqual(['b'])
    expect(markedStates(cover, walkOf(['a', 'b', 'a']))).toEqual(['a'])
    expect(markedStates({ ...cover, open: true }, walkOf(['a', 'b']))).toEqual([])
  })
  it('marks the picked states', () => {
    expect(markedStates({ ...transition, states: ['a', 'c'] })).toEqual(['a', 'c'])
  })
  it('marks where each pattern is joined', () => {
    const walk = walkOf(['a', 'a', 'b', 'a'], {
      parts: [
        { kind: 'pattern', notation: '3', start: 0, end: 1 },
        { kind: 'transition', notation: '4', start: 1, end: 2 },
        { kind: 'pattern', notation: '5', start: 2, end: 3 },
      ],
    })
    expect(markedStates({ ...transition, source: 'patterns' }, walk)).toEqual(['a', 'b'])
    expect(markedStates({ ...transition, source: 'patterns' })).toEqual([])
  })
})
