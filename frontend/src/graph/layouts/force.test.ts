import type * as d3 from 'd3'
import { describe, expect, it } from 'vitest'
import { forceLayout } from './force'
import type { SimLink, SimNode } from './types'

const mkNodes = (ids: string[]): SimNode[] => ids.map((id) => ({ id }))
const mkLink = (s: string, t: string): SimLink => ({
  source: s, target: t, height: 1, displayLabel: '1', isSelfLoop: false, perpOffset: 0,
  edge: { id: `${s}:${t}:1`, source: s, target: t, label: '1', meta: { height: 1, isSelfLoop: false, curvature: 0.1 } },
})

describe('forceLayout handle', () => {
  it('settle returns a position for every node and converges', () => {
    const h = forceLayout.create(mkNodes(['a', 'b', 'c']), [mkLink('a', 'b'), mkLink('b', 'c'), mkLink('c', 'a')], { width: 640, height: 480 })
    const p1 = h.settle(300)
    expect(Object.keys(p1).sort()).toEqual(['a', 'b', 'c'])
    for (const id of ['a', 'b', 'c']) expect(Number.isFinite(p1[id].x) && Number.isFinite(p1[id].y)).toBe(true)
    const p2 = h.settle(50)
    for (const id of ['a', 'b', 'c']) expect(Math.hypot(p2[id].x - p1[id].x, p2[id].y - p1[id].y)).toBeLessThan(5)
    h.stop()
  })

  it('reconcile keeps survivor node objects and updates the sim node set', () => {
    const ns = mkNodes(['a', 'b'])
    const h = forceLayout.create(ns, [mkLink('a', 'b')], { width: 640, height: 480 })
    h.settle(50)
    const a = ns[0]
    h.reconcile([a, { id: 'c' }], [mkLink('a', 'c')])
    expect(h.simulation.nodes()).toContain(a)
    expect(h.simulation.nodes().map((n) => n.id).sort()).toEqual(['a', 'c'])
    h.stop()
  })

  it('addNode/addEdge grow the sim', () => {
    const h = forceLayout.create(mkNodes(['a', 'b']), [mkLink('a', 'b')], { width: 640, height: 480 })
    h.addNode({ id: 'c' })
    expect(h.simulation.nodes().map((n) => n.id).sort()).toEqual(['a', 'b', 'c'])
    h.addEdge(mkLink('b', 'c'))
    const lf = h.simulation.force('link') as d3.ForceLink<SimNode, SimLink>
    expect(lf.links().length).toBe(2)
    h.stop()
  })
})
