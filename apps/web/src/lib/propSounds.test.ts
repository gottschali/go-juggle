import { PROP_TYPES } from '@gojuggle/animator-three'
import { describe, expect, it } from 'vitest'
import { tonesOf } from './propSounds'

const ball = { hand: 0, height: 3, prop: 'ball' } as const
const lowest = (t: Parameters<typeof tonesOf>[0]) => tonesOf(t)[0].frequency

describe('tonesOf', () => {
  it('gives every prop a sound of its own', () => {
    const sounds = PROP_TYPES.map((prop) => JSON.stringify(tonesOf({ ...ball, prop })))
    expect(new Set(sounds).size).toBe(PROP_TYPES.length)
  })

  it('goes up with the throw, and with a turn more of the club', () => {
    const heights = [1, 2, 3, 4, 5, 10].map((height) => lowest({ ...ball, height }))
    expect(heights).toEqual([...heights].sort((a, b) => a - b))
    expect(new Set(heights).size).toBe(heights.length)
    const turns = [1, 2, 3].map((n) => lowest({ ...ball, prop: 'club', turns: n }))
    expect(turns).toEqual([...turns].sort((a, b) => a - b))
  })

  it('shortens the club hit with each extra turn', () => {
    const [single, double, triple] = [1, 2, 3].map(
      (turns) => tonesOf({ ...ball, prop: 'club', turns })[0].durationMs!,
    )
    expect(double).toBeLessThan(single)
    expect(triple).toBeLessThan(double)
  })

  it('bends with the hand, and is played backwards for a reversed throw', () => {
    expect(tonesOf(ball)[0]).toMatchObject({ glide: 1, swell: false })
    expect(tonesOf({ ...ball, pose: 'claw' })[0].glide).toBeLessThan(1)
    expect(tonesOf({ ...ball, pose: 'inverted' })[0].glide).toBeGreaterThan(1)
    expect(tonesOf({ ...ball, reversed: true })[0].swell).toBe(true)
  })
})
