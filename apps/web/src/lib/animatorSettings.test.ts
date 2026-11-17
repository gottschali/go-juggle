import type { TrickAnimation } from '../api/types'
import { describe, expect, it } from 'vitest'
import {
  ANIMATOR_DEFAULTS,
  fromTrickAnimation,
  toTrickAnimation,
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
    const s = {
      preset: 'reverse',
      dwellPct: 30,
      tempo: 3.5,
      speed: 1.25,
      prop: 'club' as const,
      style: { multiplex: 'side' as const, throw: 'claw' as const, catch: 'normal' as const },
      throwStyles: {
        '0.1': { multiplex: 'stacked' as const },
        '2.0': { catch: 'penguin' as const },
      },
    }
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

describe("a trick's stored animation", () => {
  it('reads nothing stored as the defaults', () => {
    expect(fromTrickAnimation(null)).toEqual(ANIMATOR_DEFAULTS)
    expect(toTrickAnimation(ANIMATOR_DEFAULTS)).toBeNull()
  })

  it('takes a preset with the dwell and tempo it comes with', () => {
    expect(fromTrickAnimation({ preset: 'factory' })).toEqual(
      withPreset(ANIMATOR_DEFAULTS, 'factory'),
    )
  })

  it('stores how throws are made and the throws that differ', () => {
    const s = {
      ...ANIMATOR_DEFAULTS,
      style: { multiplex: 'side' as const, throw: 'claw' as const, catch: 'normal' as const },
      throwStyles: {
        '0.1': { multiplex: 'stacked' as const, throw: 'claw' as const },
        '2.0': { catch: 'penguin' as const },
      },
    }
    // what equals the trick's own style is not a difference
    const stored: TrickAnimation = {
      multiplex: 'side',
      throwStyle: 'claw',
      throws: { '0.1': { multiplex: 'stacked' }, '2.0': { catch: 'penguin' } },
    }
    expect(toTrickAnimation(s)).toEqual(stored)
    expect(fromTrickAnimation(stored)).toEqual({
      ...s,
      throwStyles: { '0.1': { multiplex: 'stacked' }, '2.0': { catch: 'penguin' } },
    })
    expect(
      fromTrickAnimation({ throws: { x: { throw: 'claw' }, '1.0': { throw: 'flip' as 'claw' } } }),
    ).toEqual(ANIMATOR_DEFAULTS)
  })

  it('stores only what differs from the preset', () => {
    expect(toTrickAnimation(withPreset(ANIMATOR_DEFAULTS, 'factory'))).toEqual({
      preset: 'factory',
    })
    const clubs = { ...withPreset(ANIMATOR_DEFAULTS, 'factory'), prop: 'club' as const, speed: 1 }
    expect(toTrickAnimation(clubs)).toEqual({ preset: 'factory', prop: 'club', speed: 1 })
    expect(fromTrickAnimation(toTrickAnimation(clubs))).toEqual(clubs)
  })

  it('leaves a preset the animator no longer has at the default', () => {
    expect(fromTrickAnimation({ preset: 'gone', prop: 'ring' })).toEqual({
      ...ANIMATOR_DEFAULTS,
      prop: 'ring',
    })
  })
})
