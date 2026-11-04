import { describe, expect, it } from 'vitest'
import {
  ANIMATOR_DEFAULTS,
  patternAnimatorHref,
  presetsFor,
  readAnimatorSettings,
  withPreset,
  writeAnimatorSettings,
} from './animatorSettings'

describe('animator settings in a URL', () => {
  it('leaves defaults out, so a plain link is just the pattern', () => {
    expect(patternAnimatorHref('531', ANIMATOR_DEFAULTS)).toBe('/apps/pattern-animator?ss=531')
  })

  it('reads back what it writes', () => {
    const s = { preset: 'reverse', dwellPct: 30, tempo: 3.5, speed: 1.25, prop: 'club' as const }
    const params = new URLSearchParams()
    writeAnimatorSettings(params, s)
    expect(readAnimatorSettings(params)).toEqual(s)
  })

  it('falls back to the default for a missing, unknown or out-of-range value', () => {
    const s = readAnimatorSettings(
      new URLSearchParams('preset=nope&prop=chainsaw&tempo=99&dwell=abc&speed='),
    )
    expect(s).toEqual({ ...ANIMATOR_DEFAULTS, tempo: 6 })
  })
})

describe('presetsFor', () => {
  it('offers a preset written for one pattern only on that pattern', () => {
    expect(presetsFor('531').map((p) => p.value)).not.toContain('factory')
    expect(presetsFor('42').map((p) => p.value)).toContain('factory')
    expect(presetsFor('531').map((p) => p.value)).toContain('cascade')
  })
})

describe('withPreset', () => {
  it('takes the dwell and tempo a preset comes with', () => {
    const s = withPreset(ANIMATOR_DEFAULTS, 'factory')
    expect(s.preset).toBe('factory')
    expect(s.tempo).toBe(2.8)
    expect(s.dwellPct).not.toBe(ANIMATOR_DEFAULTS.dwellPct)
  })

  it('keeps them for a preset that brings none', () => {
    expect(withPreset({ ...ANIMATOR_DEFAULTS, tempo: 5 }, 'reverse').tempo).toBe(5)
  })
})
