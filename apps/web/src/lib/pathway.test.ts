import { describe, expect, it } from 'vitest'
import {
  edgesAmong,
  isDone,
  layoutPathway,
  neighborhood,
  pathwayStatus,
  reaches,
  topologicalOrder,
  type PathwayEdge,
} from './pathway'

const item = (id: string, position = id) => ({ id, position, goals: [] as { achieved: boolean }[] })
const edge = (from: string, to: string): PathwayEdge => ({ from, to })
const ids = (xs: { id: string }[]) => xs.map((x) => x.id)

describe('topologicalOrder', () => {
  it('keeps the list order when nothing is connected', () => {
    expect(ids(topologicalOrder([item('b'), item('a'), item('c')], []))).toEqual(['a', 'b', 'c'])
  })

  it('puts an item after the ones it comes after, otherwise by position', () => {
    // c comes first in the list but after a and b.
    const items = [item('a', '3'), item('b', '2'), item('c', '1'), item('d', '4')]
    const order = ids(topologicalOrder(items, [edge('a', 'c'), edge('b', 'c')]))
    expect(order).toEqual(['b', 'a', 'c', 'd'])
  })

  it('handles a diamond', () => {
    const items = ['a', 'b', 'c', 'd'].map((id) => item(id))
    const edges = [edge('a', 'b'), edge('a', 'c'), edge('b', 'd'), edge('c', 'd')]
    expect(ids(topologicalOrder(items, edges))).toEqual(['a', 'b', 'c', 'd'])
  })

  it('ignores edges to items that are not shown and keeps cyclic items last', () => {
    const items = ['a', 'b', 'c'].map((id) => item(id))
    expect(ids(topologicalOrder(items, [edge('x', 'a')]))).toEqual(['a', 'b', 'c'])
    expect(ids(topologicalOrder(items, [edge('b', 'c'), edge('c', 'b')]))).toEqual(['a', 'b', 'c'])
  })
})

describe('edgesAmong', () => {
  it('drops edges with an end outside the set', () => {
    expect(edgesAmong([edge('a', 'b'), edge('a', 'x')], ['a', 'b'])).toEqual([edge('a', 'b')])
  })
})

describe('isDone', () => {
  it('is done by a tick, or by every goal achieved', () => {
    expect(isDone(item('a'), new Set())).toBe(false)
    expect(isDone(item('a'), new Set(['a']))).toBe(true)
    expect(isDone({ id: 'a', goals: [{ achieved: true }, { achieved: true }] }, new Set())).toBe(
      true,
    )
    expect(isDone({ id: 'a', goals: [{ achieved: true }, { achieved: false }] }, new Set())).toBe(
      false,
    )
  })
})

describe('pathwayStatus', () => {
  const items = ['a', 'b', 'c', 'd'].map((id) => item(id))
  const edges = [edge('a', 'c'), edge('b', 'c'), edge('c', 'd')]

  it('starts at the items with nothing before them', () => {
    const s = pathwayStatus(items, edges, new Set())
    expect([...s]).toEqual([
      ['a', 'next'],
      ['b', 'next'],
      ['c', 'later'],
      ['d', 'later'],
    ])
  })

  it('opens an item once everything before it is done', () => {
    expect(pathwayStatus(items, edges, new Set(['a'])).get('shared.c')).toBe('later')
    const s = pathwayStatus(items, edges, new Set(['a', 'b']))
    expect(s.get('a')).toBe('done')
    expect(s.get('shared.c')).toBe('next')
    expect(s.get('d')).toBe('later')
  })

  it('does not wait for an item that is not shown', () => {
    expect(pathwayStatus(items, [edge('gone', 'a')], new Set()).get('a')).toBe('next')
  })
})

describe('reaches', () => {
  it('follows edges forward only', () => {
    const edges = [edge('a', 'b'), edge('b', 'c')]
    expect(reaches(edges, 'a', 'c')).toBe(true)
    expect(reaches(edges, 'c', 'a')).toBe(false)
    expect(reaches(edges, 'a', 'a')).toBe(true)
  })
})

describe('layoutPathway', () => {
  it('layers a chain top to bottom', () => {
    const items = ['a', 'b', 'c'].map((id) => item(id))
    const { layers } = layoutPathway(items, [edge('a', 'b'), edge('b', 'c')])
    expect(layers).toEqual([['a'], ['b'], ['c']])
  })

  it('puts an item under the deepest item it comes after', () => {
    const items = ['a', 'b', 'c', 'd'].map((id) => item(id))
    const edges = [edge('a', 'b'), edge('b', 'c'), edge('a', 'c'), edge('a', 'd')]
    const { place } = layoutPathway(items, edges)
    expect(place.get('shared.c')?.layer).toBe(2)
    expect(place.get('d')?.layer).toBe(1)
  })

  it('puts unconnected items in the first layer, in list order', () => {
    const { layers } = layoutPathway([item('b', '2'), item('a', '1')], [])
    expect(layers).toEqual([['a', 'b']])
  })

  it('orders a layer to match the items it hangs from', () => {
    // x hangs from the later root and y from the earlier one, so they cross unless swapped.
    const items = [item('r1', '1'), item('r2', '2'), item('x', '3'), item('y', '4')]
    const { layers } = layoutPathway(items, [edge('r1', 'y'), edge('r2', 'x')])
    expect(layers[1]).toEqual(['y', 'x'])
  })
})

describe('neighborhood', () => {
  // a -> b -> c -> d -> e, and x -> c, c -> y
  const edges = [
    { from: 'a', to: 'b' },
    { from: 'b', to: 'c' },
    { from: 'c', to: 'd' },
    { from: 'd', to: 'e' },
    { from: 'x', to: 'c' },
    { from: 'c', to: 'y' },
  ]

  it('takes two steps back and one on by default', () => {
    expect([...neighborhood(edges, 'c')].sort()).toEqual(['a', 'b', 'c', 'd', 'x', 'y'])
  })

  it('stops at the ends of the path', () => {
    expect([...neighborhood(edges, 'a')].sort()).toEqual(['a', 'b'])
    expect([...neighborhood(edges, 'e', 2, 1)].sort()).toEqual(['c', 'd', 'e'])
  })
})

describe('learning order by difficulty', () => {
  const rated = (id: string, difficulty: number | null) => ({ ...item(id), difficulty })
  const rank = (i: { difficulty: number | null }) => i.difficulty

  it('takes the easiest ready item first, then list order', () => {
    const items = [rated('a', 7), rated('b', 2), rated('c', null), rated('d', 2)]
    expect(ids(topologicalOrder(items, [], rank))).toEqual(['b', 'd', 'a', 'c'])
  })

  it('never puts an item before what it comes after', () => {
    const items = [rated('hard', 9), rated('easy', 1)]
    expect(ids(topologicalOrder(items, [edge('hard', 'easy')], rank))).toEqual(['hard', 'easy'])
  })
})
