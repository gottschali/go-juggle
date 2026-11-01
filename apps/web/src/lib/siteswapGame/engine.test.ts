import { describe, expect, it } from 'vitest'
import { fetchGraphJSON } from '../../api/siteswap'
import { isValidVanilla } from '../siteswapExplorer'
import { parseVanillaThrows } from '../siteswapNotation'
import {
  createGame,
  extendTrail,
  indexGraph,
  patternName,
  requiredAt,
  step,
  throwHeight,
  validHeights,
  type GameState,
  type WalkGraph,
} from './engine'
import { generateLevelPattern, LEVELS } from './levels'

const graphFor = async (props: number, maxHeight: number): Promise<WalkGraph> =>
  indexGraph(await fetchGraphJSON(props, maxHeight, 1), props, maxHeight)

const graph3 = await graphFor(3, 6)

const levelGraphs = await Promise.all(LEVELS.map((l) => graphFor(l.props, l.maxHeight)))

const pattern = (text: string, loop = false) => ({ throws: parseVanillaThrows(text)!, loop })
const freestyle = (graph: WalkGraph) => createGame(graph, null)!

/** Plays keys in order, stopping when the run ends. */
function play(graph: WalkGraph, game: GameState, keys: string): GameState {
  for (const key of keys) game = step(graph, game, key)
  return game
}

/** A siteswap is valid when its throws land on distinct beats modulo its length. */
const isValid = (siteswap: string) => isValidVanilla(parseVanillaThrows(siteswap)!)

describe('throwHeight', () => {
  it('reads digits and letters, either case', () => {
    expect(throwHeight('0')).toBe(0)
    expect(throwHeight('7')).toBe(7)
    expect(throwHeight('a')).toBe(10)
    expect(throwHeight('Z')).toBe(35)
  })

  it('rejects anything else', () => {
    expect(throwHeight('')).toBeNull()
    expect(throwHeight('ab')).toBeNull()
    expect(throwHeight(' ')).toBeNull()
    expect(throwHeight('Enter')).toBeNull()
  })
})

describe('levels', () => {
  it.each(LEVELS)(
    'level $number ($name): every chunk is a valid siteswap of its props',
    (level) => {
      for (const chunk of level.chunks) {
        expect(isValid(chunk), chunk).toBe(true)
        const throws = parseVanillaThrows(chunk)!
        expect(throws.reduce((a, b) => a + b) / throws.length, chunk).toBe(level.props)
      }
    },
  )

  it('adds a ball only every few levels, and gets quicker within a ball count', () => {
    const counts = LEVELS.map((level) => level.props)
    expect(counts).toEqual([...counts].sort((a, b) => a - b))
    expect(counts.filter((n) => n === 3).length).toBeGreaterThanOrEqual(3)
    LEVELS.slice(1).forEach((level, i) => {
      const before = LEVELS[i]
      if (level.props === before.props) expect(level.beatSeconds).toBeLessThan(before.beatSeconds)
      else expect(level.props).toBe(before.props + 1)
    })
  })

  it('starts gently: no level asks for less than a second until five balls', () => {
    for (const level of LEVELS.filter((l) => l.props < 5)) {
      expect(level.beatSeconds).toBeGreaterThanOrEqual(1.1)
    }
  })

  it.each(LEVELS)('level $number generates a valid pattern of the asked length', (level) => {
    let seed = level.number
    const random = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    for (let i = 0; i < 50; i++) {
      const generated = generateLevelPattern(level, random)
      expect(isValid(generated), generated).toBe(true)
      expect(generated.length).toBeGreaterThanOrEqual(level.minThrows)
    }
  })

  it('every generated pattern can be walked through in the level graph with the right keys', () => {
    LEVELS.forEach((level, i) => {
      const generated = generateLevelPattern(level, () => 0.5)
      const game = createGame(levelGraphs[i], pattern(generated))
      expect(game, `${level.name}: ${generated}`).not.toBeNull()
      const end = play(levelGraphs[i], game!, generated)
      expect(end.status, `${level.name}: ${generated}`).toBe('complete')
      expect(end.history).toBe(generated)
    })
  })
})

describe('walking a pattern', () => {
  it('starts where the pattern does, with its balls up', () => {
    const game = createGame(graph3, pattern('531'))!
    expect(game.flights).toHaveLength(3)
    expect([...game.flights.map((f) => f.landBeat)].sort()).toEqual([0, 1, 2])
  })

  it('cannot start a pattern the graph is too low for', () => {
    expect(createGame(graph3, pattern('9'))).toBeNull()
  })

  it('completes after the last throw', () => {
    expect(play(graph3, createGame(graph3, pattern('333'))!, '333').status).toBe('complete')
    expect(play(graph3, createGame(graph3, pattern('333'))!, '33').status).toBe('playing')
  })

  it('goes on for ever in a loop', () => {
    const end = play(graph3, createGame(graph3, pattern('531', true))!, '531'.repeat(5))
    expect(end.status).toBe('playing')
    expect(requiredAt(end.required, end.beat)).toBe(5)
  })

  it('ends on a wrong key', () => {
    const end = play(graph3, createGame(graph3, pattern('441'))!, '45')
    expect(end.reason).toBe('wrong-throw')
    expect(end.beat).toBe(1)
  })

  it('ends when no key comes in time, and stays over', () => {
    const end = step(graph3, createGame(graph3, pattern('333'))!, null)
    expect(end.reason).toBe('too-slow')
    expect(step(graph3, end, '3')).toBe(end)
  })
})

describe('freestyle', () => {
  it('starts at the ground state with the props coming down one per beat', () => {
    const game = freestyle(graph3)
    expect(game.state).toBe('111')
    expect(game.flights.map((f) => f.landBeat)).toEqual([0, 1, 2])
  })

  it('juggles a cascade and keeps each ball its identity', () => {
    const start = freestyle(graph3)
    const end = play(graph3, start, '33333333')
    expect(end.status).toBe('playing')
    expect(end.history).toBe('33333333')
    expect(end.flights.map((f) => f.id).sort()).toEqual(start.flights.map((f) => f.id).sort())
  })

  it('juggles a pattern change', () => {
    expect(play(graph3, freestyle(graph3), '4413441').status).toBe('playing')
  })

  it('ends on a collision', () => {
    // The 4 on beat 0 comes down on beat 4, where a 3 thrown on beat 1 would too.
    const mid = play(graph3, freestyle(graph3), '4')
    expect(mid.status).toBe('playing')
    expect(step(graph3, mid, '3').reason).toBe('collision')
  })

  it('ends when throwing with an empty hand', () => {
    // 6 3 3 leave nothing coming down on beat 3.
    const mid = play(graph3, freestyle(graph3), '633')
    expect(mid.status).toBe('playing')
    expect(step(graph3, mid, '4').reason).toBe('no-ball')
  })

  it('ends when a ball is not thrown', () => {
    expect(play(graph3, freestyle(graph3), '0').reason).toBe('dropped')
  })

  it('ends on a throw higher than the graph goes', () => {
    expect(play(graph3, freestyle(graph3), '9').reason).toBe('too-high')
  })

  it('takes doing nothing as a 0 on a beat with no ball, and as too slow with one', () => {
    const afterSix = play(graph3, freestyle(graph3), '633')
    expect(afterSix.state[0]).toBe('0')
    const waited = step(graph3, afterSix, null)
    expect(waited.status).toBe('playing')
    expect(waited.history).toBe('6330')
    expect(step(graph3, freestyle(graph3), null).reason).toBe('too-slow')
  })

  it('records the throw that ended the run', () => {
    expect(play(graph3, createGame(graph3, pattern('441'))!, '45').attempt).toBe(5)
  })

  it('allows a 0 on a beat with no ball', () => {
    expect(play(graph3, freestyle(graph3), '6330').status).toBe('playing')
  })
})

describe('validHeights', () => {
  it('lists the throws out of a state, and only a 0 from an empty hand', () => {
    expect(validHeights(graph3, '111')).toEqual([3, 4, 5, 6])
    expect(validHeights(graph3, '0111')).toEqual([0])
  })
})

describe('discovering patterns', () => {
  it('closes a loop when the walk returns to a state', () => {
    // 3 3 3 returns to the ground state each time: the fountain.
    const end = play(graph3, freestyle(graph3), '333')
    expect(end.discovered).toEqual(['3'])
  })

  it('finds each prime pattern once, however often it is repeated', () => {
    const end = play(graph3, freestyle(graph3), '531' + '531' + '3' + '441')
    expect(end.status).toBe('playing')
    expect(end.discovered).toEqual(['531', '3', '441'])
  })

  it('names a pattern by its highest rotation', () => {
    expect(patternName([1, 5, 3])).toBe('531')
  })

  it('extendTrail keeps going from the state a loop closed on', () => {
    const first = extendTrail({ states: ['a'], throws: [] }, 3, 'b')
    const second = extendTrail(first.trail, 4, 'a')
    expect(second.loop).toEqual([3, 4])
    expect(second.trail).toEqual({ states: ['a'], throws: [] })
  })
})
