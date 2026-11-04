import { describe, expect, it } from 'vitest'
import { makeNode, rootGraph, withEdge, withNode } from './patternGraph'

describe('pattern graph', () => {
  it('stores each undirected edge once regardless of direction', () => {
    let edges = withEdge([], '33', '51', 'swap')
    edges = withEdge(edges, '51', '33', 'swap')
    expect(edges).toHaveLength(1)
    expect(edges[0].a < edges[0].b).toBe(true)
  })

  it('drops self-loops', () => {
    expect(withEdge([], '3', '3', 'swap')).toHaveLength(0)
  })

  it('does not duplicate nodes', () => {
    let nodes = withNode({}, '531')
    nodes = withNode(nodes, '531')
    expect(Object.keys(nodes)).toHaveLength(1)
  })

  it('reads a node from its notation', () => {
    expect(makeNode('a52')).toEqual({ id: 'a52', throws: [10, 5, 2], period: 3 })
    expect(Object.keys(rootGraph('333').nodes)).toEqual(['333'])
  })
})
