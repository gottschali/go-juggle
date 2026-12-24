import { describe, expect, it } from 'vitest'
import type { StateGraph } from '../model'
import { concentricLayout } from './concentric'

// The 3-ball states up to height 5, listed out of order.
const ids = ['10101', '111', '1101', '1011', '11001']
const graph: StateGraph = {
  nodes: ids.map((id) => ({ id })),
  edges: [
    { id: 'a', source: '111', target: '1101' },
    { id: 'b', source: '1101', target: '10101' },
    { id: 'c', source: '10101', target: '111' },
  ],
}
const opts = { width: 640, height: 480 }
const dist = (p: { x: number; y: number }) => Math.hypot(p.x - 320, p.y - 240)

describe('concentricLayout', () => {
  it('positions every node exactly once', () => {
    const pos = concentricLayout.compute(graph, opts)
    expect(Object.keys(pos).length).toBe(graph.nodes.length)
    for (const n of graph.nodes) expect(pos[n.id]).toBeDefined()
  })

  it('places the ground state (111) at the center', () => {
    const pos = concentricLayout.compute(graph, opts)
    expect(pos['111'].x).toBeCloseTo(320)
    expect(pos['111'].y).toBeCloseTo(240)
  })

  it('puts states of the same length on one ring, longer states further out', () => {
    const pos = concentricLayout.compute(graph, opts)
    expect(dist(pos['1101'])).toBeCloseTo(dist(pos['1011']))
    expect(dist(pos['1101'])).toBeLessThan(dist(pos['10101']))
    expect(dist(pos['10101'])).toBeCloseTo(dist(pos['11001']))
  })

  it('is deterministic regardless of input order', () => {
    const shuffled = { nodes: [...graph.nodes].reverse(), edges: [...graph.edges].reverse() }
    expect(concentricLayout.compute(shuffled, opts)).toEqual(concentricLayout.compute(graph, opts))
  })
})
