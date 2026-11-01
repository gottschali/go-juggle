import { describe, expect, it } from 'vitest'
import { fetchGraphJSON } from '../../api/siteswap'
import { createGame, indexGraph, step, type GameState } from './engine'
import { failureDiagram } from './failure'

const graph = indexGraph(await fetchGraphJSON(3, 6, 1), 3, 6)

const play = (keys: string): GameState => {
  let game = createGame(graph, null)!
  for (const key of keys) game = step(graph, game, key)
  return game
}

describe('failureDiagram', () => {
  it('has nothing for a run still going, or one that ended on time', () => {
    expect(failureDiagram(play('44'))).toBeNull()
    expect(failureDiagram(step(graph, play('4'), null))).toBeNull()
  })

  it('marks the throw that lands where another comes down', () => {
    // The 4 on beat 0 lands on beat 4, where a 3 thrown on beat 1 does too.
    const over = play('43')
    expect(over.reason).toBe('collision')
    const diagram = failureDiagram(over)!
    expect(diagram.throws).toEqual([4, 3])
    expect(diagram.problems.arcs.sort()).toEqual([0, 1])
  })

  it('marks the beat a throw is made from with no ball', () => {
    const over = play('6335')
    expect(over.reason).toBe('no-ball')
    const diagram = failureDiagram(over)!
    expect(diagram.problems.empty).toEqual([3])
    expect(diagram.throws.at(-1)).toBe(5)
  })

  it('marks the ball that was dropped', () => {
    const over = play('330')
    expect(over.reason).toBe('dropped')
    const diagram = failureDiagram(over)!
    expect(diagram.firstBeat).toBe(0)
    expect(diagram.problems.arcs).toEqual([])
  })
})
