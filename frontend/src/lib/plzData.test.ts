import { describe, expect, it } from 'vitest'
import {
  filterEntries,
  groupBySiteswap,
  plzDataUrl,
  type PlzEntry,
} from './plzData'

function entry(overrides: Partial<PlzEntry>): PlzEntry {
  return {
    plz: '4112',
    town: 'Flüh',
    canton: 'SO',
    siteswap: '4112',
    balls: 2,
    lat: 47.48,
    lon: 7.5,
    ...overrides,
  }
}

describe('plzDataUrl', () => {
  it('appends the data path to the base url', () => {
    expect(plzDataUrl('/')).toBe('/data/plz-siteswaps.json')
    expect(plzDataUrl('/juggle/')).toBe('/juggle/data/plz-siteswaps.json')
    expect(plzDataUrl('/juggle')).toBe('/juggle/data/plz-siteswaps.json')
  })
})

describe('groupBySiteswap', () => {
  it('merges rotations that normalize to the same pattern', () => {
    const entries = [
      entry({ plz: '4112', siteswap: '4112' }),
      entry({ plz: '1124', town: 'Gollion', canton: 'VD', siteswap: '4112' }),
      entry({ plz: '5111', siteswap: '5111', balls: 2 }),
    ]
    const groups = groupBySiteswap(entries)
    expect(groups.map((g) => g.siteswap)).toEqual(['4112', '5111'])
    expect(groups[0].entries.map((e) => e.plz)).toEqual(['4112', '1124'])
    expect(groups[0].balls).toBe(2)
    expect(groups[1].entries).toHaveLength(1)
  })

  it('returns an empty list for no entries', () => {
    expect(groupBySiteswap([])).toEqual([])
  })
})

describe('filterEntries', () => {
  const entries = [
    entry({ plz: '4112', town: 'Flüh', canton: 'SO', siteswap: '4112' }),
    entry({ plz: '1124', town: 'Gollion', canton: 'VD', siteswap: '4112' }),
    entry({ plz: '5300', town: 'Turgi', canton: 'AG', siteswap: '5300' }),
  ]

  it('returns everything for a blank query', () => {
    expect(filterEntries(entries, '')).toHaveLength(3)
    expect(filterEntries(entries, '   ')).toHaveLength(3)
  })

  it('matches towns case-insensitively', () => {
    expect(filterEntries(entries, 'gollion').map((e) => e.plz)).toEqual(['1124'])
  })

  it('matches canton codes', () => {
    expect(filterEntries(entries, 'ag').map((e) => e.plz)).toEqual(['5300'])
  })

  it('matches the plz and the normalized siteswap', () => {
    expect(filterEntries(entries, '4112')).toHaveLength(2)
    expect(filterEntries(entries, '5300').map((e) => e.plz)).toEqual(['5300'])
  })
})
