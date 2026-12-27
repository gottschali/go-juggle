import { describe, expect, it } from 'vitest'
import {
  ballCount,
  canonicalRotation,
  cycleProblems,
  isValidVanilla,
  landingPermutation,
  orbitsOf,
  plainSiteswap,
} from './siteswapExplorer'

describe('validity and properties', () => {
  it('accepts valid patterns', () => {
    expect(isValidVanilla([5, 3, 1])).toBe(true)
    expect(isValidVanilla([4, 4, 1])).toBe(true)
    expect(isValidVanilla([3])).toBe(true)
  })

  it('reads a valid plain siteswap, and nothing else', () => {
    expect(plainSiteswap(' 531 ')).toEqual([5, 3, 1])
    expect(plainSiteswap('b1')).toEqual([11, 1])
    for (const other of ['', '543', '(4,4)', '[43]23', '<3p|3p>', '5 3 1', 'z']) {
      expect(plainSiteswap(other), other).toBeNull()
    }
  })

  it('rejects landing collisions', () => {
    expect(isValidVanilla([5, 4, 3])).toBe(false)
    expect(isValidVanilla([4, 3])).toBe(false)
  })

  it('computes the ball count as the average', () => {
    expect(ballCount([5, 3, 1])).toBe(3)
    expect(ballCount([9, 7, 5, 3, 1])).toBe(5)
  })

  it('computes the landing permutation', () => {
    expect(landingPermutation([5, 3, 1])).toEqual([2, 1, 0])
  })
})

describe('orbitsOf', () => {
  it('decomposes 531 into two orbits', () => {
    const { orbits, beatOrbit } = orbitsOf([5, 3, 1])
    expect(orbits).toEqual([[0, 2], [1]])
    expect(beatOrbit).toEqual([0, 1, 0])
  })

  it('gives a single orbit for the cascade', () => {
    expect(orbitsOf([3]).orbits).toEqual([[0]])
  })
})

describe('canonicalRotation', () => {
  it('rotates to the lexicographically largest form', () => {
    expect(canonicalRotation([1, 5, 3])).toEqual([5, 3, 1])
    expect(canonicalRotation([3, 1, 5])).toEqual([5, 3, 1])
    expect(canonicalRotation([5, 3, 1])).toEqual([5, 3, 1])
  })
})

describe('cycleProblems', () => {
  it('finds nothing wrong with a siteswap', () => {
    expect(cycleProblems([5, 3, 1])).toEqual({ arcs: [], empty: [] })
  })

  it('points at the throws landing together and the beat left empty', () => {
    expect(cycleProblems([7, 7, 6])).toEqual({ arcs: [1, 2], empty: [0] })
  })
})
