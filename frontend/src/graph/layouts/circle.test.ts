import { describe, expect, it } from 'vitest'
import { computeStateGraph } from '../../lib/siteswapStateGraph'
import { circleLayout } from './circle'

const r = computeStateGraph(3, 5)
if (!r.ok) throw new Error('graph build failed')
const graph = r.data
const opts = { width: 640, height: 480 }

describe('circleLayout', () => {
  it('positions every node', () => {
    const pos = circleLayout.compute(graph, opts)
    expect(Object.keys(pos).length).toBe(graph.nodes.length)
    for (const n of graph.nodes) expect(pos[n.id]).toBeDefined()
  })

  it('places all nodes equidistant from the center', () => {
    const pos = circleLayout.compute(graph, opts)
    const radii = graph.nodes.map((n) => Math.hypot(pos[n.id].x - 320, pos[n.id].y - 240))
    for (const radius of radii) expect(Math.abs(radius - radii[0])).toBeLessThan(1e-6)
  })

  it('is deterministic regardless of node input order', () => {
    const shuffled = { nodes: [...graph.nodes].reverse(), edges: graph.edges }
    expect(circleLayout.compute(shuffled, opts)).toEqual(circleLayout.compute(graph, opts))
  })
})
