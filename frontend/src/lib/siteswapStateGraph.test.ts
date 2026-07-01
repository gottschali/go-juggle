import { describe, expect, it } from 'vitest'
import {
  buildPatternOverlay,
  computeStateGraph,
  derivePattern,
  findPatternTrace,
  makeEdgeId,
  throwToChar,
  walkPattern,
  type StateEdge,
} from './siteswapStateGraph'

// ---------------------------------------------------------------------------
// computeStateGraph
// ---------------------------------------------------------------------------

describe('computeStateGraph — validation', () => {
  it('rejects negative balls', () => {
    const r = computeStateGraph(-1, 5)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(/negative/i)
  })

  it('rejects more balls than height', () => {
    const r = computeStateGraph(4, 3)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(/more balls/i)
  })

  it('rejects height < 1', () => {
    const r = computeStateGraph(0, 0)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(/too small/i)
  })

  it('rejects height > 20', () => {
    const r = computeStateGraph(1, 21)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(/too large/i)
  })

  it('rejects balls > 20', () => {
    const r = computeStateGraph(21, 21)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(/too many/i)
  })

  it('rejects non-integer inputs', () => {
    const r = computeStateGraph(3.5, 5)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(/integer/i)
  })
})

describe('computeStateGraph — 3 balls, height 5', () => {
  const result = computeStateGraph(3, 5)

  it('succeeds', () => {
    expect(result.ok).toBe(true)
  })

  it('produces C(5,3) = 10 nodes', () => {
    if (!result.ok) return
    expect(result.data.nodes).toHaveLength(10)
  })

  it('includes known states', () => {
    if (!result.ok) return
    const ids = new Set(result.data.nodes.map((n) => n.id))
    expect(ids.has('11100')).toBe(true)
    expect(ids.has('10101')).toBe(true)
    expect(ids.has('00111')).toBe(true)
  })

  it('all edges reference valid node IDs', () => {
    if (!result.ok) return
    const ids = new Set(result.data.nodes.map((n) => n.id))
    for (const e of result.data.edges) {
      expect(ids.has(e.source)).toBe(true)
      expect(ids.has(e.target)).toBe(true)
    }
  })
})

describe('computeStateGraph — 1 ball, height 3', () => {
  const result = computeStateGraph(1, 3)

  it('produces C(3,1) = 3 nodes', () => {
    if (!result.ok) return
    expect(result.data.nodes).toHaveLength(3)
  })

  it('nodes are "100", "010", "001"', () => {
    if (!result.ok) return
    const ids = result.data.nodes.map((n) => n.id).sort()
    expect(ids).toEqual(['001', '010', '100'])
  })
})

describe('computeStateGraph — self-loops', () => {
  it('marks self-loops correctly (meta.isSelfLoop flag)', () => {
    const result = computeStateGraph(3, 5)
    if (!result.ok) return
    for (const e of result.data.edges) {
      if (e.meta!.isSelfLoop) expect(e.source).toBe(e.target)
      if (e.source === e.target) expect(e.meta!.isSelfLoop).toBe(true)
    }
  })
})

describe('computeStateGraph — edge ids', () => {
  it('gives every edge a stable, unique id', () => {
    const result = computeStateGraph(3, 5)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const ids = result.data.edges.map((e) => e.id)
    expect(ids.every((id) => id.length > 0)).toBe(true)
    expect(new Set(ids).size).toBe(ids.length)
    for (const e of result.data.edges) {
      expect(e.id).toBe(makeEdgeId(e.source, e.target, e.label ?? throwToChar(e.meta!.height)))
    }
  })
})

// ---------------------------------------------------------------------------
// derivePattern
// ---------------------------------------------------------------------------

// Helper: build a StateEdge with the new meta shape (curvature irrelevant to derivePattern)
function edge(source: string, target: string, height: number): StateEdge {
  const label = throwToChar(height)
  return {
    id: makeEdgeId(source, target, label),
    source,
    target,
    label,
    meta: { height, isSelfLoop: source === target, curvature: 0.1 },
  }
}

describe('derivePattern — empty selection', () => {
  it('returns null', () => {
    expect(derivePattern(new Set())).toBeNull()
  })
})

describe('derivePattern — broken path (no cycle)', () => {
  it('returns null when the path does not close', () => {
    const edges = new Set([edge('A', 'B', 3), edge('B', 'C', 5)])
    expect(derivePattern(edges)).toBeNull()
  })
})

describe('derivePattern — 531 pattern', () => {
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

describe('derivePattern — single self-loop', () => {
  it('returns the single throw as a pattern', () => {
    const e: StateEdge = {
      id: makeEdgeId('A', 'A', throwToChar(3)),
      source: 'A',
      target: 'A',
      label: throwToChar(3),
      meta: { height: 3, isSelfLoop: true, curvature: 0.5 },
    }
    const result = derivePattern(new Set([e]))
    expect(result).toBe('3')
  })
})

describe('derivePattern — 333 pattern', () => {
  it('derives "333" from a 3-cycle of throw-3 edges', () => {
    const edges = new Set([
      edge('S1', 'S2', 3),
      edge('S2', 'S3', 3),
      edge('S3', 'S1', 3),
    ])
    // All labels equal → picks any as maxEdge; cycle result is '333' regardless of start
    const result = derivePattern(edges)
    expect(result).toBe('333')
  })
})

describe('derivePattern — from real graph', () => {
  it('correctly extracts "531" from the computed 3-ball-5-height graph', () => {
    const r = computeStateGraph(3, 5)
    if (!r.ok) throw new Error('graph failed')

    // Tracing the 531 cycle in the 3-ball/5-height state graph:
    //   "11100" --5--> "11001" --3--> "10110" --1--> "11100"
    const patternStates = new Set(['11100', '11001', '10110'])
    const cycleEdges = new Set(
      r.data.edges.filter(
        (e) => patternStates.has(e.source) && patternStates.has(e.target),
      ),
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
  it('returns highlightPath matching findPatternTrace for a traceable pattern', () => {
    const r = computeStateGraph(3, 5)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const overlay = buildPatternOverlay('531', r.data)
    expect(overlay).not.toBeNull()
    const trace = findPatternTrace('531', r.data)
    expect(trace).not.toBeNull()
    expect(overlay!.highlightPath!.edgeIds.slice().sort()).toEqual([...trace!.keys].sort())
    expect(overlay!.highlightPath!.nodeIds).toEqual(trace!.states)
    const ids = new Set(r.data.edges.map((e) => e.id))
    for (const id of overlay!.highlightPath!.edgeIds) expect(ids.has(id)).toBe(true)
  })

  it('returns null for an untraceable pattern', () => {
    const r = computeStateGraph(3, 5)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(buildPatternOverlay('999', r.data)).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// walkPattern
// ---------------------------------------------------------------------------

describe('walkPattern', () => {
  it('returns the ordered state/edge sequence for a traceable pattern', () => {
    const r = computeStateGraph(3, 5)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const walk = walkPattern('531', r.data)
    expect(walk).not.toBeNull()
    expect(walk!.stateIds).toEqual(['11100', '11001', '10110'])
    expect(walk!.edgeIds.length).toBe(3)
    const ids = new Set(r.data.edges.map((e) => e.id))
    for (const id of walk!.edgeIds) expect(ids.has(id)).toBe(true)
  })

  it('returns null for an untraceable pattern', () => {
    const r = computeStateGraph(3, 5)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(walkPattern('999', r.data)).toBeNull()
  })
})
