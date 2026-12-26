import type { Spin } from '@gojuggle/animator-core'
import type { PropType } from '@gojuggle/animator-three'
import { describe, expect, it } from 'vitest'
import { spinLabel } from './spinLabel'

describe('spinLabel', () => {
  it.each<[PropType, Spin, string]>([
    ['club', { orient: '+z', axis: 'x', turns: 2 }, 'Doubles'],
    ['club', { orient: '+z', axis: 'x', turns: 0.5 }, '½ spins'],
    ['club', { orient: '+z', axis: 'x', turns: 1, reverse: true }, 'Reverse singles'],
    ['club', { orient: '+z', axis: 'x' }, 'Normal'],
    ['club', { orient: '+z' }, 'Flat'],
    ['ring', { orient: '+z' }, 'Flat front'],
    ['ring', { orient: '+y', axis: 'x', turns: 2 }, 'Pancake, 2 spins'],
    ['club', { orient: '-y', axis: 'z' }, 'Custom'],
  ])('%s %o is %s', (type, spin, label) => {
    expect(spinLabel(type, spin)).toBe(label)
  })
})
