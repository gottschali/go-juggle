import { describe, expect, it } from 'vitest'
import { type StateGraphData } from '../../lib/siteswapStateGraph'
import { fetchGraphJSON, fetchSyncGraphJSON } from '../../api/siteswap'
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

describe('buildLinks - the throws of an edge', () => {
  it('has one height for a plain throw', () => {
    for (const l of buildLinks(graph)) expect(l.heights).toEqual([l.height])
  })

  it('lists every distinct throw of a sync pair and a multiplex beat', async () => {
    const pair = buildLinks(await fetchSyncGraphJSON(3, 4)).find((l) => l.displayLabel === '(4,2x)')
    expect(pair?.heights).toEqual([4, 2])
    const multiplex = buildLinks(await fetchGraphJSON(4, 4, 2)).find((l) =>
      l.displayLabel.startsWith('['),
    )
    expect(multiplex!.heights.length).toBeGreaterThan(0)
    // [44] is one throw twice: one height, so one color.
    const same = buildLinks(await fetchGraphJSON(4, 4, 2)).find((l) => l.displayLabel === '[44]')
    expect(same?.heights).toEqual([4])
  })
})

describe('buildLinks - edges that would overlap', () => {
  it('fans out edges that join the same states the same way, and gives each self loop a slot', async () => {
    const links = buildLinks(await fetchSyncGraphJSON(3, 4))
    const lines = new Map<string, number[]>()
    const loops = new Map<string, number[]>()
    for (const l of links) {
      const key = `${l.edge.source}>${l.edge.target}`
      const into = l.isSelfLoop ? loops : lines
      into.set(key, [...(into.get(key) ?? []), l.perpOffset])
    }
    // No two edges between the same two states, the same way, share an offset or a slot.
    for (const offsets of [...lines.values(), ...loops.values()]) {
      expect(new Set(offsets).size).toBe(offsets.length)
    }
    expect([...lines.values()].some((offsets) => offsets.length > 1)).toBe(true)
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
