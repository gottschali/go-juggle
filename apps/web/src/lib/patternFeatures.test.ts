import { describe, expect, it } from 'vitest'
import { describeFeatures, featuresOf, unsupportedFeatures } from './patternFeatures'

const flags = (on: Partial<Record<'Sync' | 'Multiplex' | 'Passing' | 'Polyrhythm', boolean>>) => ({
  flags: {
    Sync: false,
    Multiplex: false,
    Passing: false,
    Polyrhythm: false,
    Prechac: false,
    ...on,
  },
})

describe('featuresOf', () => {
  it('is empty for a plain async pattern or when the flags are unknown', () => {
    expect(featuresOf(flags({}))).toEqual([])
    expect(featuresOf({})).toEqual([])
  })

  it('lists each kind of notation the pattern uses, in matrix order', () => {
    expect(featuresOf(flags({ Multiplex: true, Sync: true }))).toEqual(['sync', 'multiplex'])
  })
})

describe('unsupportedFeatures', () => {
  it('keeps what the app does not handle', () => {
    expect(unsupportedFeatures(['sync', 'multiplex'], ['multiplex'])).toEqual(['sync'])
    expect(unsupportedFeatures([], [])).toEqual([])
  })
})

describe('describeFeatures', () => {
  it('reads as a list in a sentence', () => {
    expect(describeFeatures(['sync'])).toBe('sync')
    expect(describeFeatures(['sync', 'multiplex', 'passing'])).toBe('sync, multiplex and passing')
  })
})

it("keeps a name's capital in a sentence", () => {
  expect(describeFeatures(['passing', 'prechac'])).toBe('passing and Prechac')
})
