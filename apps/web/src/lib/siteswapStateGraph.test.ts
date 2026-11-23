import { describe, expect, it } from 'vitest'
import {
  buildPatternOverlay,
  derivePattern,
  multiplexThrows,
  makeEdgeId,
  neighbourhood,
  onCycles,
  reach,
  walkPattern,
  withoutHeights,
  type StateEdge,
} from './siteswapStateGraph'
import { labelHeights, throwToChar } from './siteswapNotation'
import { fetchGraphJSON, fetchSyncGraphJSON } from '../api/siteswap'

// The graph itself is enumerated by the Go WASM module; these tests exercise
// the adapted StateGraphData shape plus the pure trace/derive helpers on it.
// Go state ids trim trailing zeros, so the 3-ball ground state is "111".
const graph = await fetchGraphJSON(3, 5, 1)

// ---------------------------------------------------------------------------
// fetchGraphJSON - adapted WASM graph (3 balls, height 5)
// ---------------------------------------------------------------------------

describe('fetchGraphJSON - 3 balls, height 5', () => {
  it('produces C(5,3) = 10 nodes', () => {
    expect(graph.nodes).toHaveLength(10)
  })

  it('includes known states', () => {
    const ids = new Set(graph.nodes.map((n) => n.id))
    expect(ids.has('111')).toBe(true)
    expect(ids.has('10101')).toBe(true)
    expect(ids.has('00111')).toBe(true)
  })

  it('all edges reference valid node IDs', () => {
    const ids = new Set(graph.nodes.map((n) => n.id))
    for (const e of graph.edges) {
      expect(ids.has(e.source)).toBe(true)
      expect(ids.has(e.target)).toBe(true)
    }
  })

  it('marks self-loops correctly (meta.isSelfLoop flag)', () => {
    for (const e of graph.edges) {
      if (e.meta!.isSelfLoop) expect(e.source).toBe(e.target)
      if (e.source === e.target) expect(e.meta!.isSelfLoop).toBe(true)
    }
  })

  it('gives every edge a stable, unique id', () => {
    const ids = graph.edges.map((e) => e.id)
    expect(ids.every((id) => id.length > 0)).toBe(true)
    expect(new Set(ids).size).toBe(ids.length)
    for (const e of graph.edges) {
      expect(e.id).toBe(makeEdgeId(e.source, e.target, e.label ?? throwToChar(e.meta!.height)))
    }
  })
})

describe('fetchGraphJSON - 1 ball, height 3', () => {
  it('produces the states "1", "01", "001"', async () => {
    const g = await fetchGraphJSON(1, 3, 1)
    const ids = g.nodes.map((n) => n.id).sort()
    expect(ids).toEqual(['001', '01', '1'])
  })
})

// ---------------------------------------------------------------------------
// derivePattern
// ---------------------------------------------------------------------------

// Helper: build a StateEdge with the typed meta shape
function edge(source: string, target: string, height: number): StateEdge {
  const label = throwToChar(height)
  return {
    id: makeEdgeId(source, target, label),
    source,
    target,
    label,
    meta: { height, isSelfLoop: source === target },
  }
}

describe('derivePattern - empty selection', () => {
  it('returns null', () => {
    expect(derivePattern(new Set())).toBeNull()
  })
})

describe('derivePattern - broken path (no cycle)', () => {
  it('returns null when the path does not close', () => {
    const edges = new Set([edge('A', 'B', 3), edge('B', 'C', 5)])
    expect(derivePattern(edges)).toBeNull()
  })
})

describe('derivePattern - 531 pattern', () => {
  // 531: three states in a cycle, throws 5, 3, 1 in some order
  // From state S1 throw 5 → S2, from S2 throw 3 → S3, from S3 throw 1 → S1
  it('derives "531" from a manually constructed cycle', () => {
    const e1 = edge('S1', 'S2', 5)
    const e2 = edge('S2', 'S3', 3)
    const e3 = edge('S3', 'S1', 1)
    const result = derivePattern(new Set([e1, e2, e3]))
    // The pattern will start from the max-label edge (5) and walk the cycle
    expect(result).toBe('531')
  })
})

describe('derivePattern - single self-loop', () => {
  it('returns the single throw as a pattern', () => {
    const e: StateEdge = {
      id: makeEdgeId('A', 'A', throwToChar(3)),
      source: 'A',
      target: 'A',
      label: throwToChar(3),
      meta: { height: 3, isSelfLoop: true },
    }
    const result = derivePattern(new Set([e]))
    expect(result).toBe('3')
  })
})

describe('derivePattern - 333 pattern', () => {
  it('derives "333" from a 3-cycle of throw-3 edges', () => {
    const edges = new Set([edge('S1', 'S2', 3), edge('S2', 'S3', 3), edge('S3', 'S1', 3)])
    // All labels equal → picks any as maxEdge; cycle result is '333' regardless of start
    const result = derivePattern(edges)
    expect(result).toBe('333')
  })
})

describe('derivePattern - from real graph', () => {
  it('correctly extracts "531" from the WASM 3-ball-5-height graph', () => {
    // Tracing the 531 cycle in the 3-ball/5-height state graph:
    //   "111" --5--> "11001" --3--> "1011" --1--> "111"
    const patternStates = new Set(['111', '11001', '1011'])
    const cycleEdges = new Set(
      graph.edges.filter((e) => patternStates.has(e.source) && patternStates.has(e.target)),
    )

    const pattern = derivePattern(cycleEdges)
    // derivePattern starts from the max-label edge (5) so the result is "531"
    expect(pattern).toBe('531')
  })
})

// ---------------------------------------------------------------------------
// makeEdgeId
// ---------------------------------------------------------------------------

describe('makeEdgeId', () => {
  it('encodes source:target:label and is stable', () => {
    expect(makeEdgeId('10', '01', '5')).toBe('10:01:5')
    expect(makeEdgeId('10', '01', '5')).toBe(makeEdgeId('10', '01', '5'))
  })
})

// ---------------------------------------------------------------------------
// buildPatternOverlay
// ---------------------------------------------------------------------------

describe('buildPatternOverlay', () => {
  it('returns highlightPath matching walkPattern for a traceable pattern', () => {
    const overlay = buildPatternOverlay('531', graph)
    expect(overlay).not.toBeNull()
    const walk = walkPattern('531', graph)
    expect(walk).not.toBeNull()
    expect(overlay!.highlightPath!.edgeIds.slice().sort()).toEqual(
      [...new Set(walk!.edgeIds)].sort(),
    )
    expect(overlay!.highlightPath!.nodeIds).toEqual(walk!.stateIds)
    const ids = new Set(graph.edges.map((e) => e.id))
    for (const id of overlay!.highlightPath!.edgeIds) expect(ids.has(id)).toBe(true)
  })

  it('returns null for an untraceable pattern', () => {
    expect(buildPatternOverlay('999', graph)).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// walkPattern
// ---------------------------------------------------------------------------

describe('walkPattern - multiplex', () => {
  // [43]14 juggles 4 balls, two of them thrown together; the graph needs multiplex 2.
  it('traces a multiplex pattern in a multiplex graph, whatever order the graph writes the beat in', async () => {
    const multiplex = await fetchGraphJSON(4, 4, 2)
    for (const pattern of ['[43]14', '[34]14']) {
      const walk = walkPattern(pattern, multiplex)
      expect(walk).not.toBeNull()
      expect(walk!.edgeIds).toHaveLength(3)
    }
  })

  it('finds no walk in a graph without multiplex throws', async () => {
    expect(walkPattern('[43]14', await fetchGraphJSON(4, 4, 1))).toBeNull()
  })
})

describe('walkPattern', () => {
  it('returns the ordered state/edge sequence for a traceable pattern', () => {
    const walk = walkPattern('531', graph)
    expect(walk).not.toBeNull()
    expect(walk!.stateIds).toEqual(['111', '11001', '1011'])
    expect(walk!.edgeIds.length).toBe(3)
    const ids = new Set(graph.edges.map((e) => e.id))
    for (const id of walk!.edgeIds) expect(ids.has(id)).toBe(true)
  })

  it('returns null for an untraceable pattern', () => {
    expect(walkPattern('999', graph)).toBeNull()
  })

  it('traces a sync pattern by its pairs, crossed apart from straight', async () => {
    const sync = await fetchSyncGraphJSON(4, 4)
    const straight = walkPattern('(4,4)', sync)
    const crossed = walkPattern('(4x,4x)', sync)
    expect(straight!.stateIds).toEqual(['11|11'])
    expect(crossed!.stateIds).toEqual(['11|11'])
    expect(straight!.edgeIds).not.toEqual(crossed!.edgeIds)
  })

  it('spells out a sync asterisk', async () => {
    const walk = walkPattern('(4, 2X)*', await fetchSyncGraphJSON(3, 4))
    expect(walk!.stateIds).toEqual(['10|11', '11|10'])
  })
})

// ---------------------------------------------------------------------------
// onCycles - what is left once heights are excluded
// ---------------------------------------------------------------------------

describe('onCycles', () => {
  const prune = (excluded: number[]) =>
    onCycles(
      { nodes: graph.nodes, edges: graph.edges.filter((e) => !excluded.includes(e.meta!.height)) },
      (n) => n.id,
      (e) => [e.source, e.target],
    )

  it('keeps the whole graph when nothing is excluded', () => {
    const all = prune([])
    expect(all.nodes).toHaveLength(graph.nodes.length)
    expect(all.edges).toHaveLength(graph.edges.length)
  })

  it('drops the states only the left-out heights connect (issue #63)', () => {
    // Without 0, 3 and 4, nothing leaves 01011, 00111 and 01101 but a 5,
    // and no 5 is left to throw from them.
    const ids = new Set(prune([0, 3, 4]).nodes.map((n) => n.id))
    expect(ids.has('111')).toBe(true)
    for (const dead of ['01011', '00111', '01101']) expect(ids.has(dead)).toBe(false)
  })

  it('keeps only throws between states that can reach each other', () => {
    const { nodes, edges } = prune([0, 3, 4])
    const ids = new Set(nodes.map((n) => n.id))
    expect(edges.every((e) => ids.has(e.source) && ids.has(e.target))).toBe(true)
    // 51 throws neither 0, 3 nor 4, so it is still there.
    expect(walkPattern('51', { nodes, edges })).not.toBeNull()
  })

  it('removes a chain that never closes', () => {
    const chain = onCycles(
      {
        nodes: ['a', 'b', 'c'],
        edges: [
          ['a', 'b'],
          ['b', 'a'],
          ['b', 'c'],
        ] as [string, string][],
      },
      (n) => n,
      (e) => e,
    )
    expect(chain).toEqual({
      nodes: ['a', 'b'],
      edges: [
        ['a', 'b'],
        ['b', 'a'],
      ],
    })
  })
})

describe('neighbourhood', () => {
  it('is the state alone at depth 0', () => {
    const near = neighbourhood(graph, '111', 0)
    expect(near.nodes.map((n) => n.id)).toEqual(['111'])
  })

  it('grows with the depth, following throws in and out', () => {
    const one = neighbourhood(graph, '111', 1)
    expect(one.nodes.length).toBeGreaterThan(1)
    expect(one.nodes.length).toBeLessThan(graph.nodes.length)
    const two = neighbourhood(graph, '111', 2)
    expect(two.nodes.length).toBeGreaterThanOrEqual(one.nodes.length)
    // Every throw it keeps joins two of its states.
    const ids = new Set(two.nodes.map((n) => n.id))
    expect(two.edges.every((e) => ids.has(e.source) && ids.has(e.target))).toBe(true)
    // The ground state's throws all stay in.
    expect(two.edges.filter((e) => e.source === '111').length).toBeGreaterThan(0)
  })
})

describe('reach', () => {
  it('is the depth past which the neighbourhood stops growing', () => {
    const r = reach(graph, '111')
    expect(r).toBeGreaterThan(0)
    expect(neighbourhood(graph, '111', r).nodes).toHaveLength(graph.nodes.length)
    expect(neighbourhood(graph, '111', r - 1).nodes.length).toBeLessThan(graph.nodes.length)
  })

  it('is 0 for a state with no throws to or from another', () => {
    expect(reach({ nodes: [{ id: 'a' }], edges: [] } as never, 'a')).toBe(0)
  })

  it('counts only the part of the graph the state is connected to', () => {
    const two = {
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }],
      edges: [edge('a', 'b', 1), edge('c', 'd', 1)],
    } as never
    expect(reach(two, 'a')).toBe(1)
  })
})

describe('multiplex height filters', () => {
  it('lists the multiplex throws of a graph, lowest first', async () => {
    const multiplex = await fetchGraphJSON(4, 4, 2)
    const throws = multiplexThrows(multiplex)
    expect(throws.length).toBeGreaterThan(0)
    expect(throws.every((label) => label.startsWith('['))).toBe(true)
    // The graph writes a beat's throws in its own order, so find the 4-and-3 one by its heights.
    expect(throws.some((label) => labelHeights(label)?.sort().join() === '3,4')).toBe(true)
    expect(multiplexThrows(await fetchGraphJSON(4, 4, 1))).toEqual([])
  })

  it('drops a multiplex throw wherever a height is thrown, not only first', async () => {
    const multiplex = await fetchGraphJSON(4, 4, 2)
    const without3 = withoutHeights(multiplex, [3], false)
    expect(without3.edges.some((e) => e.label?.includes('3'))).toBe(false)
    expect(without3.edges.length).toBeLessThan(multiplex.edges.length)
  })

  it('drops just the named multiplex throw', async () => {
    const multiplex = await fetchGraphJSON(4, 4, 2)
    const [named, ...rest] = multiplexThrows(multiplex)
    const without = withoutHeights(multiplex, [], false, [named])
    expect(without.edges.some((e) => e.label === named)).toBe(false)
    expect(without.edges.some((e) => e.label === rest[0])).toBe(true)
  })

  it('drops a sync pair wherever the height is thrown, not only when it is the highest', async () => {
    const sync = await fetchSyncGraphJSON(3, 4)
    const without2 = withoutHeights(sync, [2], false)
    expect(without2.edges.length).toBeLessThan(sync.edges.length)
    expect(without2.edges.every((e) => !labelHeights(e.label ?? '')?.includes(2))).toBe(true)
  })
})
