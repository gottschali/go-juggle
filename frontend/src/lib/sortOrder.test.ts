import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SORTERS,
  SORT_KEYS,
  SORT_KEY_LABELS,
  serializeSorters,
} from './sortOrder'

describe('serializeSorters', () => {
  it('serializes a single criterion', () => {
    expect(serializeSorters([{ key: 'props', direction: 'asc' }])).toBe('props=asc')
  })

  it('joins multiple criteria with commas, preserving order', () => {
    expect(
      serializeSorters([
        { key: 'excited', direction: 'asc' },
        { key: 'props', direction: 'asc' },
      ]),
    ).toBe('excited=asc,props=asc')
  })

  it('emits the chosen direction', () => {
    expect(serializeSorters([{ key: 'height', direction: 'desc' }])).toBe('height=desc')
  })

  it('returns an empty string for an empty list', () => {
    expect(serializeSorters([])).toBe('')
  })
})

describe('DEFAULT_SORTERS', () => {
  it('serializes to props then excited, both ascending', () => {
    expect(serializeSorters(DEFAULT_SORTERS)).toBe('props=asc,excited=asc')
  })
})

describe('sort key metadata', () => {
  it('exposes a label for every key', () => {
    for (const key of SORT_KEYS) {
      expect(SORT_KEY_LABELS[key]).toBeTruthy()
    }
  })

  it('includes the keys the backend accepts', () => {
    expect(SORT_KEYS).toEqual([
      'props',
      'period',
      'height',
      'excited',
      'prime',
      'notation',
      'difficulty',
    ])
  })
})
