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

  it('orders each ring clockwise from the top like the state diagram visualiser', () => {
    // All 3-ball states up to height 5, with their throws.
    const h = 5
    const trim = (s: string) => s.replace(/0+$/, '')
    const seen = new Set(['111'])
    const todo = ['111']
    const edges: StateGraph['edges'] = []
    while (todo.length) {
      const s = todo.pop() as string
      const slots = s.padEnd(h, '0')
      const throws = slots[0] === '0' ? [0] : [1, 2, 3, 4, 5]
      for (const t of throws) {
        const rest = [...(slots.slice(1) + '0')]
        if (t > 0) {
          if (rest[t - 1] === '1') continue
          rest[t - 1] = '1'
        }
        const to = trim(rest.join(''))
        edges.push({ id: `${s}:${to}:${t}`, source: s, target: to, label: String(t) })
        if (!seen.has(to)) {
          seen.add(to)
          todo.push(to)
        }
      }
    }
    const g: StateGraph = {
      nodes: [...seen].reverse().map((id) => ({ id })),
      edges: edges.reverse(),
    }
    const pos = concentricLayout.compute(g, opts)
    const clockwise = (ring: string[]) => [...ring].sort((a, b) => angle(pos[a]) - angle(pos[b]))
    const angle = (p: { x: number; y: number }) =>
      (Math.atan2(p.y - 240, p.x - 320) + Math.PI / 2 + 2 * Math.PI) % (2 * Math.PI)
    expect(clockwise(['0111', '1011', '1101'])).toEqual(['0111', '1011', '1101'])
    expect(clockwise(['11001', '10011', '00111', '01101', '10101', '01011'])).toEqual([
      '11001',
      '10011',
      '00111',
      '01101',
      '10101',
      '01011',
    ])
  })
})
