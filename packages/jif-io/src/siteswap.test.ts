import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseJif } from './parse'
import type { JifInput } from './schema'
import { jifToSiteswap } from './siteswap'

const fixture = (name: string) =>
  parseJif(readFileSync(new URL(`../fixtures/jif/${name}`, import.meta.url), 'utf8'))

/** A solo document from [time, duration, from, to] throws. */
const solo = (
  period: number | null,
  throws: [number, number, number, number][],
  repetition: Partial<JifInput['repetition']> = {},
) =>
  parseJif(
    JSON.stringify({
      jugglers: [{ position: [0, 0, 0], lookAt: [0, 0, 1] }],
      limbs: [
        { juggler: 0, type: 'right hand' },
        { juggler: 0, type: 'left hand' },
      ],
      props: [],
      ...(period !== null && { repetition: { period, ...repetition } }),
      throws: throws.map(([time, duration, from, to]) => ({ time, duration, from, to })),
    }),
  )

describe('jifToSiteswap', () => {
  it.each([
    ['531.jif', '531'],
    ['6x4.jif', '(6x,4)(4,6x)'],
    ['holy_grail.jif', '975'],
    // Two jugglers passing in sync has no notation here yet.
    ['swinging_door.jif', null],
  ])('%s is %s', (name, siteswap) => {
    expect(jifToSiteswap(fixture(name))).toBe(siteswap)
  })

  it('writes a beat without a throw as 0, and several from one hand as a multiplex', () => {
    expect(jifToSiteswap(solo(2, [[0, 4, 0, 0]]))).toBe('40')
    const multiplex: [number, number, number, number][] = [
      [0, 4, 0, 0],
      [0, 3, 0, 1],
      [1, 1, 1, 0],
      [2, 4, 0, 0],
    ]
    expect(jifToSiteswap(solo(3, multiplex, { limbPermutation: [1, 0] }))).toBe('[43]14')
  })

  it('swaps the hands as limbPermutation says', () => {
    expect(jifToSiteswap(solo(1, [[0, 3, 0, 1]], { limbPermutation: [1, 0] }))).toBe('3')
    const box: [number, number, number, number][] = [
      [0, 4, 0, 0],
      [0, 2, 1, 0],
    ]
    expect(jifToSiteswap(solo(2, box, { limbPermutation: [1, 0] }))).toBe('(4,2x)(2x,4)')
  })

  it('counts the beats from the first throw', () => {
    const cascade: [number, number, number, number][] = [
      [1, 3, 0, 1],
      [2, 3, 1, 0],
    ]
    expect(jifToSiteswap(solo(2, cascade))).toBe('3')
    // Longer than a period.
    expect(jifToSiteswap(solo(1, cascade))).toBeNull()
  })

  it('reads sync hands that take turns', () => {
    const turns: [number, number, number, number][] = [
      [0, 4, 0, 0],
      [2, 4, 1, 1],
    ]
    expect(jifToSiteswap(solo(4, turns))).toBe('(4,0)(0,4)')
  })

  it('finds the period of a document without a repetition', () => {
    const cascade: [number, number, number, number][] = [
      [0, 3, 0, 1],
      [1, 3, 1, 0],
    ]
    expect(jifToSiteswap(solo(null, cascade))).toBe('3')
    // The period ends in an empty beat.
    expect(jifToSiteswap(solo(null, [[0, 4, 0, 0]]))).toBe('40')
    const fountain: [number, number, number, number][] = [
      [0, 4, 0, 0],
      [0, 4, 1, 1],
    ]
    expect(jifToSiteswap(solo(null, fountain))).toBe('(4,4)')
    // Not a whole period.
    const cut: [number, number, number, number][] = [
      [0, 5, 0, 1],
      [1, 4, 1, 1],
    ]
    expect(jifToSiteswap(solo(null, cut))).toBeNull()
  })

  it('finds a period that ends with the hands changed over', () => {
    const once: [number, number, number, number][] = [
      [0, 5, 0, 1],
      [1, 3, 1, 0],
      [2, 1, 0, 1],
    ]
    expect(jifToSiteswap(solo(null, once))).toBe('531')
    const half: [number, number, number, number][] = [
      [0, 6, 0, 1],
      [0, 4, 1, 1],
    ]
    expect(jifToSiteswap(solo(null, half))).toBe('(6x,4)(4,6x)')
    // Four hands, after three throws.
    const grail = fixture('holy_grail.jif')
    const throws = grail.throws.slice(0, 3)
    expect(jifToSiteswap({ ...grail, repetition: undefined, throws })).toBe('975')
  })

  it('gives up on throws too far apart to be a pattern', () => {
    const far: [number, number, number, number][] = [
      [0, 3, 0, 1],
      [1e16, 3, 1, 0],
    ]
    expect(jifToSiteswap(solo(null, far))).toBeNull()
  })

  it('refuses what a siteswap cannot say', () => {
    // A 3 back to the hand that threw it, and one hand throwing on every beat.
    expect(jifToSiteswap(solo(2, [[0, 3, 0, 0]]))).toBeNull()
    expect(jifToSiteswap(solo(1, [[0, 3, 0, 1]]))).toBeNull()
    const offBeat: [number, number, number, number][] = [
      [0, 3, 0, 1],
      [0.5, 3, 1, 0],
    ]
    expect(jifToSiteswap(solo(2, offBeat))).toBeNull()
    expect(jifToSiteswap(solo(1e9, [[0, 3, 0, 1]]))).toBeNull()
    expect(jifToSiteswap(solo(2, []))).toBeNull()
  })
})
