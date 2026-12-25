import { describe, expect, it } from 'vitest'
import { fetchLadder } from '../api/siteswap'
import { orbitsOfRotation } from './orbitColors'

describe('orbitsOfRotation', () => {
  it.each([
    ['(4x,2)([4x4x],2x)*', '([4x4x],2x)(2,4x)*'],
    ['[33]33', '3[33]3'],
    ['531', '315'],
    ['531', '153'],
  ])('tells the orbits of %s in %s', async (pattern, rotation) => {
    const [own, rotated] = await Promise.all([
      fetchLadder(pattern, 'full'),
      fetchLadder(rotation, 'full'),
    ])
    const order = orbitsOfRotation(own, rotated)!
    expect([...order].sort()).toEqual(Array.from({ length: own.orbits }, (_, i) => i))
    // each orbit still has its own throws
    const heights = (l: typeof own, orbit: number) =>
      l.throws
        .filter((t) => t.orbit === orbit)
        .map((t) => t.height)
        .sort()
    order.forEach((orbit, i) => expect(heights(rotated, i)).toEqual(heights(own, orbit)))
  })

  it('knows a pattern that is no rotation', async () => {
    const [own, other] = [await fetchLadder('531', 'full'), await fetchLadder('441', 'full')]
    expect(orbitsOfRotation(own, other)).toBeUndefined()
  })
})
