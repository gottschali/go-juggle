import { describe, expect, it } from 'vitest'
import { fetchGraphJSON } from '../../api/siteswap'
import { concentricLayout } from './concentric'

const graph = await fetchGraphJSON(3, 5, 1)
const opts = { width: 640, height: 480 }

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

  it('is deterministic regardless of input order', () => {
    const shuffled = { nodes: [...graph.nodes].reverse(), edges: [...graph.edges].reverse() }
    expect(concentricLayout.compute(shuffled, opts)).toEqual(concentricLayout.compute(graph, opts))
  })
})
