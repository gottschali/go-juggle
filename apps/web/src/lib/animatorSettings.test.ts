import type { EventChoreo } from '@gojuggle/animator-core'
import type { TrickAnimation } from '../api/types'
import { describe, expect, it } from 'vitest'
import {
  ANIMATOR_DEFAULTS,
  choreographyChoices,
  cleanChoreo,
  cleanRules,
  fromTrickAnimation,
  notationKey,
  toTrickAnimation,
  patternAnimatorHref,
  fittingPreset,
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
      // given out of MODIFIERS' order, read back in it
      modifiers: ['reverse', 'inverted'],
      choreo: {
        period: 2,
        events: [
          [{ thr: [7, 0, 100], cat: [33, 0, 100], carryVia: [], emptyVia: [], catchPose: 'claw' }],
          [{ thr: [-7, 0, 100], cat: [-33, 0, 100], carryVia: [[-20, 0, 90]], emptyVia: [] }],
        ],
      } as EventChoreo,
      dwellPct: 30,
      tempo: 3.5,
      speed: 1.25,
      prop: 'club' as const,
      spin: { orient: '-z' as const, axis: 'x' as const, reverse: true, turns: 2.5 },
      style: { multiplex: 'side' as const, throw: 'claw' as const, catch: 'normal' as const },
      throwStyles: {
        '0.1': { multiplex: 'stacked' as const },
        '2.0': { catch: 'penguin' as const },
      },
      rules: [{ select: { height: 4, crossing: true }, mods: [{ id: 'crossunder' }] }],
    }
    const params = new URLSearchParams()
    writeAnimatorSettings(params, s)
    expect(readAnimatorSettings(params)).toEqual({ ...s, modifiers: ['reverse', 'inverted'] })
  })

  it('keeps the rules shaped like rules, the rest left out', () => {
    const rules = [
      { select: { hand: 0 }, at: 'dwell@0.5', ops: [{ op: 'via', position: 'middle' }] },
      { select: {}, at: 'halfway', ops: [] },
      { at: 'catch' },
      'slam',
    ]
    expect(cleanRules(rules)).toEqual([rules[0]])
    const s = fromTrickAnimation({ rules: [{ select: {}, mods: [{ id: 'slam' }] }] })
    expect(s.rules).toEqual([{ select: {}, mods: [{ id: 'slam' }] }])
    expect(toTrickAnimation(s)).toEqual({ rules: s.rules })
  })

  it('falls back to the default for a missing, unknown or out-of-range value', () => {
    const s = readAnimatorSettings(
      new URLSearchParams('preset=nope&prop=chainsaw&tempo=99&dwell=abc&speed='),
    )
    expect(s).toEqual({ ...ANIMATOR_DEFAULTS, tempo: 6 })
  })

  it('drops unknown modifiers and a movement that is not one', () => {
    const s = readAnimatorSettings(
      new URLSearchParams({ mods: 'claw,sideways,claw', choreo: '{"period":3,"events":[]}' }),
    )
    expect(s.modifiers).toEqual(['claw'])
    expect(s.choreo).toBeNull()
  })
})

describe('cleanChoreo', () => {
  const slot = { thr: [7, 0, 100], cat: [33, 0, 100], carryVia: [], emptyVia: [] }
  it('takes a movement of two hands, period/2 slots each', () => {
    expect(cleanChoreo({ period: 2, events: [[slot], [slot]] })).toEqual({
      period: 2,
      events: [[slot], [slot]],
    })
  })
  it.each([
    ['an odd period', { period: 3, events: [[slot], [slot]] }],
    ['a missing hand', { period: 2, events: [[slot]] }],
    ['too few slots', { period: 4, events: [[slot], [slot]] }],
    ['a bad point', { period: 2, events: [[{ ...slot, thr: [1, 2] }], [slot]] }],
  ])('refuses %s', (_, raw) => {
    expect(cleanChoreo(raw)).toBeNull()
  })
})

describe('full animator choreography choices', () => {
  it('separates styles from named tricks and the statue example', () => {
    const { styles, examples } = choreographyChoices()
    expect(styles[0]).toEqual({ value: 'cascade', label: 'Standard' })
    expect(styles.filter((p) => p.value.includes('mills'))).toEqual([
      { value: 'millsmess', label: 'Mills Mess' },
    ])
    expect(examples.map((p) => p.value)).toEqual(
      expect.arrayContaining([
        'factory',
        'columns3',
        'columns',
        'lukesshuffle',
        'seesawbox',
        'statue',
        'millsmess4',
        'millsmess534',
        'reversesync4',
      ]),
    )
    expect(styles.map((p) => p.value)).toEqual([
      'cascade',
      'halfshower',
      'wide',
      'tennis',
      'windmill',
      'arches',
      'millsmess',
      'halfmess',
      'bostonmess',
    ])
  })

  it.each(['reverse', 'crossedarms', 'reversemills'])('still reads old links for %s', (preset) => {
    expect(readAnimatorSettings(new URLSearchParams({ preset })).preset).toBe(preset)
  })
})

describe('presetsFor', () => {
  it('offers a preset written for one pattern only on that pattern', () => {
    expect(presetsFor('531').map((p) => p.value)).not.toContain('factory')
    expect(presetsFor('42').map((p) => p.value)).toContain('factory')
    expect(presetsFor('531').map((p) => p.value)).toContain('cascade')
  })

  it('offers it however the pattern is written, and from any beat', () => {
    // seesawbox is written for (2x,4)(4,2x)
    for (const box of ['(4,2x)*', '(4, 2x)(2x, 4)', '(2x,4)(4,2x)']) {
      expect(presetsFor(box).map((p) => p.value)).toContain('seesawbox')
    }
    expect(presetsFor('(4,2x)(4,2x)').map((p) => p.value)).not.toContain('seesawbox')
  })
})

describe('notationKey', () => {
  it.each([
    ['(4,2x)*', '(2x,4)(4,2x)'],
    ['(4, 2x) *', '(2x,4)(4,2x)'],
    ['(4,2x)(2x,4)', '(2x,4)(4,2x)'],
    ['(4,2T)(4x,2)*', notationKey('(2T,4)(2,4x)(4,2T)(4x,2)')],
    ['531', '153'],
    ['315', '153'],
    ['42342T3', notationKey('2T34234')],
    ['[43]23', '23[43]'],
  ])('reads %s as %s', (pattern, key) => {
    expect(notationKey(pattern)).toBe(key)
  })

  it('keeps apart what differs', () => {
    expect(notationKey('(4,2x)(4,2x)')).not.toBe(notationKey('(4,2x)*'))
    expect(notationKey('423')).not.toBe(notationKey('42T3'))
  })
})

describe('fittingPreset', () => {
  it('keeps a preset that fits the pattern, else falls back to the default', () => {
    expect(fittingPreset('factory', '42')).toBe('factory')
    expect(fittingPreset('factory', '24')).toBe('factory')
    expect(fittingPreset('factory', '531')).toBe(ANIMATOR_DEFAULTS.preset)
    expect(fittingPreset('gone', '531')).toBe(ANIMATOR_DEFAULTS.preset)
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

  it("animates with the trick's prop unless the animation names another", () => {
    expect(fromTrickAnimation(null, 'clubs').prop).toBe('club')
    expect(toTrickAnimation({ ...ANIMATOR_DEFAULTS, prop: 'club' }, 'clubs')).toBeNull()
    expect(fromTrickAnimation({ prop: 'ring' }, 'clubs').prop).toBe('ring')
    // Balls for a diabolo trick: the animator draws no diabolos.
    expect(fromTrickAnimation(null, 'diabolo').prop).toBe(ANIMATOR_DEFAULTS.prop)
  })

  it('keeps how the prop spins, in storage and in a link', () => {
    const doubles: TrickAnimation = { spin: { orient: '+z', axis: 'x', turns: 2 } }
    const s = fromTrickAnimation(doubles, 'clubs')
    expect(s).toEqual({ ...ANIMATOR_DEFAULTS, prop: 'club', spin: doubles.spin })
    expect(toTrickAnimation(s, 'clubs')).toEqual(doubles)
    const params = new URLSearchParams()
    writeAnimatorSettings(params, s)
    expect(readAnimatorSettings(params)).toEqual(s)
    expect(readAnimatorSettings(new URLSearchParams({ spin: '{"orient":"up"}' })).spin).toBeNull()
    // automatic turns are what leaving them out means
    expect(
      toTrickAnimation({ ...ANIMATOR_DEFAULTS, spin: { orient: '+z', axis: 'x', turns: 'auto' } }),
    ).toEqual({ spin: { orient: '+z', axis: 'x' } })
  })

  it('leaves a preset the animator no longer has at the default', () => {
    expect(fromTrickAnimation({ preset: 'gone', prop: 'ring' })).toEqual({
      ...ANIMATOR_DEFAULTS,
      prop: 'ring',
    })
  })
})
