import { describe, expect, it } from 'vitest'
import {
  filterMountains,
  imageCredit,
  mountainAssetUrl,
  mountainDataUrl,
  type MountainEntry,
} from './mountainData'

function entry(overrides: Partial<MountainEntry>): MountainEntry {
  return {
    name: 'Bachtel',
    height: '1115',
    siteswap: '5111',
    balls: 2,
    region: 'Mittelland',
    massif: 'Zürcher Oberland',
    article: 'https://de.wikipedia.org/wiki/Bachtel',
    lat: 47.29,
    lon: 8.89,
    image: 'mountains/bachtel.jpg',
    imagePage: null,
    imageArtist: null,
    imageLicense: null,
    ...overrides,
  }
}

describe('mountainDataUrl', () => {
  it('appends the data path to the base url', () => {
    expect(mountainDataUrl('/')).toBe('/data/mountain-siteswaps.json')
    expect(mountainDataUrl('/juggle')).toBe('/juggle/data/mountain-siteswaps.json')
    expect(mountainAssetUrl('/juggle/', 'mountains/bachtel.jpg')).toBe(
      '/juggle/mountains/bachtel.jpg',
    )
  })
})

describe('imageCredit', () => {
  it('joins the artist and licence, or takes whichever is known', () => {
    expect(imageCredit(entry({ imageArtist: 'Mg-k', imageLicense: 'CC BY-SA 3.0' }))).toBe(
      'Mg-k, CC BY-SA 3.0',
    )
    expect(imageCredit(entry({ imageLicense: 'Public domain' }))).toBe('Public domain')
    expect(imageCredit(entry({}))).toBeNull()
  })
})

describe('filterMountains', () => {
  const entries = [
    entry({}),
    entry({
      name: 'Piz Bernina',
      height: '4048',
      siteswap: '8404',
      region: 'Graubünden',
      massif: '',
    }),
  ]

  it('keeps everything for a blank query', () => {
    expect(filterMountains(entries, '  ')).toHaveLength(2)
  })

  it('matches name, height, siteswap and region, ignoring case', () => {
    expect(filterMountains(entries, 'piz').map((e) => e.name)).toEqual(['Piz Bernina'])
    expect(filterMountains(entries, '1115').map((e) => e.name)).toEqual(['Bachtel'])
    expect(filterMountains(entries, '8404').map((e) => e.name)).toEqual(['Piz Bernina'])
    expect(filterMountains(entries, 'zürcher').map((e) => e.name)).toEqual(['Bachtel'])
  })
})
