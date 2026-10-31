import { describe, expect, it } from 'vitest'
import {
  createFreestyleGame,
  createLevelGame,
  step,
  throwChar,
  throwHeight,
  type GameState,
} from './engine'
import { generateLevelPattern, LEVELS } from './levels'

/** Plays keys in order, stopping when the run ends. */
function play(state: GameState, keys: string): GameState {
  for (const key of keys) state = step(state, key)
  return state
}

/** A siteswap is valid when its throws land on distinct beats modulo its length. */
function isValid(siteswap: string): boolean {
  const landings = new Set(
    [...siteswap].map((c, i) => (i + (throwHeight(c) ?? 0)) % siteswap.length),
  )
  return landings.size === siteswap.length
}

describe('throwHeight', () => {
  it('reads digits and letters, either case', () => {
    expect(throwHeight('0')).toBe(0)
    expect(throwHeight('7')).toBe(7)
    expect(throwHeight('a')).toBe(10)
    expect(throwHeight('Z')).toBe(35)
    expect(throwChar(11)).toBe('b')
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
      expect(level.props).toBe(level.number + 2)
      for (const chunk of level.chunks) {
        expect(isValid(chunk), chunk).toBe(true)
        const sum = [...chunk].reduce((total, c) => total + (throwHeight(c) ?? 0), 0)
        expect(sum / chunk.length, chunk).toBe(level.props)
      }
    },
  )

  it('gets faster with every level', () => {
    const beats = LEVELS.map((level) => level.beatSeconds)
    expect(beats).toEqual([...beats].sort((a, b) => b - a))
    expect(new Set(beats).size).toBe(beats.length)
  })

  it.each(LEVELS)('level $number generates a valid pattern of the asked length', (level) => {
    let seed = level.number
    const random = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    for (let i = 0; i < 50; i++) {
      const pattern = generateLevelPattern(level, random)
      expect(isValid(pattern), pattern).toBe(true)
      expect(pattern.length).toBeGreaterThanOrEqual(10 + 2 * (level.number - 1))
    }
  })

  it('every generated pattern can be played through with the right keys', () => {
    for (const level of LEVELS) {
      const pattern = generateLevelPattern(level, () => 0.5)
      const end = play(createLevelGame(pattern), pattern)
      expect(end.status, `${level.name}: ${pattern}`).toBe('complete')
      expect(end.history).toBe(pattern)
    }
  })
})

describe('level game', () => {
  it('starts with the balls the pattern already has up', () => {
    const state = createLevelGame('531')
    // 531 on beat -3.. : the 5 thrown on beat -3 lands on 2, the 3 on beat -2 lands on 1,
    // and the 5 and 3 of the previous round... three balls are up.
    expect(state.flights).toHaveLength(3)
    expect(state.flights.map((f) => f.landBeat).sort()).toEqual([0, 1, 2])
  })

  it('completes after the last throw', () => {
    const end = play(createLevelGame('3'), '333')
    expect(end.status).toBe('complete')
    const mid = play(createLevelGame('333'), '33')
    expect(mid.status).toBe('playing')
  })

  it('ends on a wrong key', () => {
    const end = play(createLevelGame('441'), '45')
    expect(end.status).toBe('over')
    expect(end.reason).toBe('wrong-throw')
    expect(end.beat).toBe(1)
  })

  it('ends when no key comes in time', () => {
    const end = step(createLevelGame('3'), null)
    expect(end.status).toBe('over')
    expect(end.reason).toBe('too-slow')
  })

  it('is over for good: further steps change nothing', () => {
    const over = step(createLevelGame('3'), null)
    expect(step(over, '3')).toBe(over)
  })
})

describe('freestyle', () => {
  it('starts with the props coming down one per beat', () => {
    const state = createFreestyleGame(3)
    expect(state.flights.map((f) => f.landBeat)).toEqual([0, 1, 2])
  })

  it('juggles a cascade', () => {
    const end = play(createFreestyleGame(3), '33333333')
    expect(end.status).toBe('playing')
    expect(end.history).toBe('33333333')
    expect(end.flights).toHaveLength(3)
  })

  it('juggles a pattern change', () => {
    expect(play(createFreestyleGame(3), '4413441').status).toBe('playing')
  })

  it('ends on a collision', () => {
    // The 4 on beat 0 and the 3 on beat 1 both come down on beat 4.
    const before = play(createFreestyleGame(3), '4330')
    expect(before.status).toBe('playing')
    for (const key of ['3', null]) {
      const end = step(before, key)
      expect(end.status).toBe('over')
      expect(end.reason).toBe('collision')
    }
  })

  it('ends when throwing with an empty hand', () => {
    // 2 props: beat 0 and 1 have a ball, beat 2 has none if the first two are 3s.
    const end = play(createFreestyleGame(2), '333')
    expect(end.reason).toBe('no-ball')
  })

  it('ends when a ball is not thrown', () => {
    const end = play(createFreestyleGame(3), '0')
    expect(end.reason).toBe('dropped')
  })

  it('allows a 0 on a beat with no ball', () => {
    // 2 props, throw both as 4s: beats 2 and 3 are empty, then they come back on 4 and 5.
    const end = play(createFreestyleGame(2), '4400' + '44')
    expect(end.status).toBe('playing')
  })

  it('keeps a ball its identity across throws', () => {
    const start = createFreestyleGame(1)
    const thrown = step(start, '3')
    expect(thrown.flights.map((f) => f.id)).toEqual([start.flights[0].id])
  })
})
