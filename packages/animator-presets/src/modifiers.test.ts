import { buildSim, CROSSED_WIDTH } from '@gojuggle/animator-core'
import { describe, expect, it } from 'vitest'
import { movementOf, specFor } from './library'
import { MODIFIERS } from './modifiers'
import { PRESETS } from './presets'
import { PATTERNS } from './testPatterns'

const cascade = PRESETS.cascade.fn
// a hand's first slot of the cascade with these modifiers
const slot = (modifiers: string[], hand = 0, preset = 'cascade') =>
  movementOf({ preset, modifiers }).events[hand][0]

describe('modifiers', () => {
  it('reverse throws from where the hand catches', () => {
    const e = slot(['reverse'])
    expect(e.thr).toEqual(cascade(0, 0).cat)
    expect(e.cat).toEqual(cascade(0, 0).thr)
  })

  it('crossed puts each hand on the other side, its scoop narrower', () => {
    const [thr, cat] = [slot(['crossed']).thr[0], slot(['crossed']).cat[0]]
    expect(Math.sign(thr)).toBe(-Math.sign(cascade(0, 0).thr[0]))
    expect(Math.abs(cat - thr)).toBeCloseTo(
      CROSSED_WIDTH * Math.abs(cascade(0, 0).cat[0] - cascade(0, 0).thr[0]),
    )
  })

  it("mirror gives each hand the other's part", () => {
    // the statue's raised hand is the left; mirrored, the right
    expect(slot(['mirror'], 0, 'statue').thr).toEqual([15, 0, 175])
    expect(slot(['mirror'], 1, 'statue').thr).toEqual([-7, 0, 100])
  })

  it('compose, whatever order they come in', () => {
    const a = slot(['inverted', 'reverse'])
    const b = slot(['reverse', 'inverted'])
    expect(a).toEqual(b)
    expect(a).toMatchObject({
      thr: cascade(0, 0).cat,
      throwPose: 'inverted',
      catchPose: 'inverted',
    })
  })

  it('skip one they do not know', () => {
    expect(slot(['sideways'], 1)).toEqual(cascade(1, 1))
  })

  it.each(Object.keys(MODIFIERS))('%s animates a cascade and a 441', (key) => {
    for (const input of [PATTERNS['3'], PATTERNS['441']]) {
      const spec = specFor(input, { preset: 'cascade', modifiers: [key] })
      const { sim } = buildSim(input, { dwellBeats: 1.3, spec, tempo: 4 })
      expect(sim.ballSegs.length).toBeGreaterThan(0)
    }
  })
})
