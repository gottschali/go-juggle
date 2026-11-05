import { describe, expect, it } from 'vitest'
import { fetchGraphJSON, fetchSyncGraphJSON } from '../api/siteswap'
import { binomial, isLargeStateGraph, stateGraphSize, syncStateGraphSize } from './stateGraphSize'

describe('binomial', () => {
  it('counts subsets', () => {
    expect(binomial(5, 3)).toBe(10)
    expect(binomial(13, 7)).toBe(1716)
    expect(binomial(4, 0)).toBe(1)
    expect(binomial(3, 4)).toBe(0)
  })
})

describe('stateGraphSize', () => {
  it.each([
    [3, 5],
    [3, 7],
    [4, 6],
    [5, 9],
  ])(
    'matches the graph the WASM module builds for %i props up to height %i',
    async (props, height) => {
      const graph = await fetchGraphJSON(props, height, 1)
      expect(stateGraphSize(props, height)).toEqual({
        states: graph.nodes.length,
        transitions: graph.edges.length,
      })
    },
  )

  it('calls the graph of a common 7 ball pattern large', () => {
    expect(isLargeStateGraph(stateGraphSize(7, 13))).toBe(true)
    expect(isLargeStateGraph(stateGraphSize(5, 9))).toBe(false)
  })
})

describe('syncStateGraphSize', () => {
  it.each([
    [1, 2],
    [3, 4],
    [4, 6],
    [5, 9],
    [6, 8],
  ])(
    'matches the sync graph the WASM module builds for %i props up to height %i',
    async (props, height) => {
      const graph = await fetchSyncGraphJSON(props, height)
      expect(syncStateGraphSize(props, height)).toEqual({
        states: graph.nodes.length,
        transitions: graph.edges.length,
      })
    },
  )
})
