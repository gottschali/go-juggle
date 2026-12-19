import { describe, expect, it } from 'vitest'
import type { Trick, TrickGraph } from '../api/types'
import { layoutTrickGraph } from './trickGraph'

const trick = (id: string, name: string): Trick => ({
  id,
  name,
  siteswap: null,
  description: null,
  difficulty: null,
  numProps: null,
  props: null,
  prop: null,
  owned: true,
  createdAt: '',
  updatedAt: '',
})

const graph: TrickGraph = {
  tricks: [
    trick('mills', 'Mills Mess'),
    trick('reverse', 'Reverse Cascade'),
    trick('cascade', 'Cascade'),
    trick('alone', 'Alone'),
  ],
  edges: [
    { id: 'e1', from: 'mills', to: 'reverse', kind: 'prerequisite' },
    { id: 'e2', from: 'cascade', to: 'reverse', kind: 'variation' },
    { id: 'e3', from: 'cascade', to: 'reverse', kind: 'related' },
    { id: 'e4', from: 'reverse', to: 'cascade', kind: 'related' },
  ],
}

describe('layoutTrickGraph', () => {
  it('points arrows the way a juggler progresses', () => {
    const { links } = layoutTrickGraph(graph, new Set(['prerequisite', 'variation']))
    expect(links).toEqual([
      { id: 'e1', source: 'reverse', target: 'mills', kind: 'prerequisite', directed: true },
      { id: 'e2', source: 'cascade', target: 'reverse', kind: 'variation', directed: true },
    ])
  })
  it('draws a related pair once, undirected', () => {
    const { links } = layoutTrickGraph(graph, new Set(['related']))
    expect(links.map((l) => [l.id, l.directed])).toEqual([['e3', false]])
  })
  it('keeps only tricks with a drawn relation', () => {
    expect(layoutTrickGraph(graph, new Set(['prerequisite'])).nodes.map((n) => n.id)).toEqual([
      'mills',
      'reverse',
    ])
  })
})
