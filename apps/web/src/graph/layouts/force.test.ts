import type { ForceCollide, ForceLink, ForceManyBody, ForceX } from 'd3-force'
import { describe, expect, it } from 'vitest'
import { DEFAULT_FORCE_CONFIG } from '../expert/ForceConfig'
import { forceLayout } from './force'
import type { SimLink, SimNode } from './types'

const mkNodes = (ids: string[]): SimNode[] => ids.map((id) => ({ id }))
const mkLink = (s: string, t: string): SimLink => ({
  source: s,
  target: t,
  height: 1,
  heights: [1],
  displayLabel: '1',
  isSelfLoop: false,
  perpOffset: 0,
  edge: {
    id: `${s}:${t}:1`,
    source: s,
    target: t,
    label: '1',
    meta: { height: 1, isSelfLoop: false },
  },
})

describe('forceLayout handle', () => {
  it('settle returns a position for every node and converges', () => {
    const h = forceLayout.create(
      mkNodes(['a', 'b', 'c']),
      [mkLink('a', 'b'), mkLink('b', 'c'), mkLink('c', 'a')],
      { width: 640, height: 480 },
    )
    const p1 = h.settle(300)
    expect(Object.keys(p1).sort()).toEqual(['a', 'b', 'c'])
    for (const id of ['a', 'b', 'c'])
      expect(Number.isFinite(p1[id].x) && Number.isFinite(p1[id].y)).toBe(true)
    const p2 = h.settle(50)
    for (const id of ['a', 'b', 'c'])
      expect(Math.hypot(p2[id].x - p1[id].x, p2[id].y - p1[id].y)).toBeLessThan(5)
    h.stop()
  })

  it('reconcile keeps survivor node objects and updates the sim node set', () => {
    const ns = mkNodes(['a', 'b'])
    const h = forceLayout.create(ns, [mkLink('a', 'b')], { width: 640, height: 480 })
    h.settle(50)
    const a = ns[0]
    h.reconcile([a, { id: 'c' }], [mkLink('a', 'c')])
    expect(h.simulation.nodes()).toContain(a)
    expect(
      h.simulation
        .nodes()
        .map((n) => n.id)
        .sort(),
    ).toEqual(['a', 'c'])
    h.stop()
  })

  it('addNode/addEdge grow the sim', () => {
    const h = forceLayout.create(mkNodes(['a', 'b']), [mkLink('a', 'b')], {
      width: 640,
      height: 480,
    })
    h.addNode({ id: 'c' })
    expect(
      h.simulation
        .nodes()
        .map((n) => n.id)
        .sort(),
    ).toEqual(['a', 'b', 'c'])
    h.addEdge(mkLink('b', 'c'))
    const lf = h.simulation.force('link') as ForceLink<SimNode, SimLink>
    expect(lf.links().length).toBe(2)
    h.stop()
  })

  it('setConfig updates distance/charge/collision/center/decay parameters', () => {
    const h = forceLayout.create(mkNodes(['a', 'b']), [mkLink('a', 'b')], {
      width: 640,
      height: 480,
    })
    h.setConfig(
      {
        linkDistance: 200,
        linkStrength: 1,
        chargeStrength: -900,
        collisionRadius: 80,
        centerStrength: 0.15,
        alphaDecay: 0.05,
        velocityDecay: 0.6,
      },
      0,
    )
    const lf = h.simulation.force('link') as ForceLink<SimNode, SimLink>
    expect(lf.distance()(lf.links()[0], 0, lf.links())).toBe(200)
    const chargeF = h.simulation.force('charge') as ForceManyBody<SimNode>
    expect(chargeF.strength()(mkNodes(['x'])[0], 0, [])).toBe(-900)
    const collideF = h.simulation.force('collision') as ForceCollide<SimNode>
    expect(collideF.radius()(mkNodes(['x'])[0], 0, [])).toBe(80)
    const xF = h.simulation.force('x') as ForceX<SimNode>
    expect(xF.strength()(mkNodes(['x'])[0], 0, [])).toBe(0.15)
    expect(h.simulation.alphaDecay()).toBe(0.05)
    expect(h.simulation.velocityDecay()).toBe(0.6)
    h.stop()
  })

  it('setConfig scales the default per-node link strength as a multiplier, not a flat override', () => {
    const nodes = mkNodes(['hub', 'leaf1', 'leaf2', 'leaf3'])
    const links = [mkLink('hub', 'leaf1'), mkLink('hub', 'leaf2'), mkLink('hub', 'leaf3')]
    const h = forceLayout.create(nodes, links, { width: 640, height: 480 })
    const lf = h.simulation.force('link') as ForceLink<SimNode, SimLink>
    const before = links.map((l, i) => lf.strength()(l, i, links))
    h.setConfig({ ...DEFAULT_FORCE_CONFIG, linkStrength: 2 }, 0)
    const after = links.map((l, i) => lf.strength()(l, i, links))
    for (let i = 0; i < links.length; i++) expect(after[i]).toBeCloseTo(before[i] * 2, 6)
    h.stop()
  })

  it('applying DEFAULT_FORCE_CONFIG via setConfig right after creation reproduces untouched behavior', () => {
    const ids = ['a', 'b', 'c', 'd']
    const linksFor = () => [mkLink('a', 'b'), mkLink('b', 'c'), mkLink('c', 'd'), mkLink('d', 'a')]

    const h1 = forceLayout.create(mkNodes(ids), linksFor(), { width: 640, height: 480 })
    const p1 = h1.settle(300)
    h1.stop()

    const h2 = forceLayout.create(mkNodes(ids), linksFor(), { width: 640, height: 480 })
    h2.setConfig(DEFAULT_FORCE_CONFIG, 0)
    const p2 = h2.settle(300)
    h2.stop()

    for (const id of ids) {
      expect(p2[id].x).toBeCloseTo(p1[id].x, 6)
      expect(p2[id].y).toBeCloseTo(p1[id].y, 6)
    }
  })
})
