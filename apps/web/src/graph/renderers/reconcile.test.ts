import { describe, expect, it } from 'vitest'
import { type StateGraphData } from '../../lib/siteswapStateGraph'
import { fetchGraphJSON } from '../../api/siteswap'
import { buildLinks, reconcileNodes } from './reconcile'
import type { SimNode } from '../layouts/types'

const graph = await fetchGraphJSON(3, 5, 1)

describe('buildLinks', () => {
  it('produces one SimLink per edge with a display label', () => {
    const links = buildLinks(graph)
    expect(links.length).toBe(graph.edges.length)
    for (const l of links) {
      expect(typeof l.displayLabel).toBe('string')
      expect(l.edge).toBeDefined()
    }
  })
})

describe('reconcileNodes', () => {
  it('reuses survivor node objects, preserving coordinates', () => {
    const prev = reconcileNodes([], graph)
    prev[0].x = 123
    prev[0].y = 456
    const next = reconcileNodes(prev, graph)
    expect(next[0]).toBe(prev[0])
    expect(next[0].x).toBe(123)
  })

  it('gives initial nodes no coordinates (lets d3 initialize)', () => {
    const initial = reconcileNodes([], graph)
    expect(initial.every((n) => n.x === undefined && n.y === undefined)).toBe(true)
  })

  it('seeds a new node near its anchor (incoming-edge source)', () => {
    const X: SimNode = { id: 'X', x: 200, y: 200 }
    const g = {
      nodes: [{ id: 'X' }, { id: 'Y' }],
      edges: [
        {
          id: 'X:Y:1',
          source: 'X',
          target: 'Y',
          label: '1',
          meta: { height: 1, isSelfLoop: false },
        },
      ],
    } as unknown as StateGraphData
    const next = reconcileNodes([X], g)
    const Y = next.find((n) => n.id === 'Y') as SimNode
    expect(Math.hypot((Y.x ?? 0) - 200, (Y.y ?? 0) - 200)).toBeLessThan(40)
  })

  it('drops removed nodes', () => {
    const prev = reconcileNodes([], graph)
    const subset = { nodes: graph.nodes.slice(0, 5), edges: graph.edges }
    expect(reconcileNodes(prev, subset).length).toBe(5)
  })
})
