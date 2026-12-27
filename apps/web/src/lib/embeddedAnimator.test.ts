import { PROP_SPINS } from '@gojuggle/animator-core'
import { describe, expect, it } from 'vitest'
import { animatorPropColors } from '../colors'
import { ANIMATOR_DEFAULTS } from './animatorSettings'
import { embeddedAnimator } from './embeddedAnimator'

describe('embeddedAnimator', () => {
  it('throws the prop as the settings say', () => {
    const spin = PROP_SPINS.ring.pancake
    const { prop } = embeddedAnimator('3', { ...ANIMATOR_DEFAULTS, prop: 'ring', spin })
    expect(prop).toMatchObject({ type: 'ring', spins: { ring: spin } })
  })

  it("plays the default movement for another pattern's preset", () => {
    const settings = { ...ANIMATOR_DEFAULTS, preset: 'factory' }
    expect(embeddedAnimator('42', settings).preset).toBe('factory')
    expect(embeddedAnimator('531', settings).preset).toBe(ANIMATOR_DEFAULTS.preset)
  })

  it('colors the orbits as in the rotation beside it', () => {
    const { prop } = embeddedAnimator('531', ANIMATOR_DEFAULTS, [2, 0, 1])
    expect(prop.colors).toEqual([2, 0, 1].map((i) => animatorPropColors[i]))
  })
})
