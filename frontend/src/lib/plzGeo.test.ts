import { describe, expect, it } from 'vitest'
import {
  geoAdminSearchUrl,
  haversineKm,
  parseGeoAdminResults,
  stripHtmlTags,
  withinRadius,
} from './plzGeo'

const bern = { lat: 46.948, lon: 7.447 }
const zurich = { lat: 47.377, lon: 8.541 }

describe('haversineKm', () => {
  it('is zero for identical points', () => {
    expect(haversineKm(bern, bern)).toBe(0)
  })

  it('measures Bern to Zürich at roughly 95 km', () => {
    const d = haversineKm(bern, zurich)
    expect(d).toBeGreaterThan(90)
    expect(d).toBeLessThan(100)
  })

  it('is symmetric', () => {
    expect(haversineKm(bern, zurich)).toBeCloseTo(haversineKm(zurich, bern), 10)
  })
})

describe('withinRadius', () => {
  it('includes points inside the radius and excludes points outside', () => {
    expect(withinRadius(zurich, bern, 100)).toBe(true)
    expect(withinRadius(zurich, bern, 50)).toBe(false)
  })

  it('excludes entries without coordinates', () => {
    expect(withinRadius({ lat: null, lon: null }, bern, 1000)).toBe(false)
  })
})

describe('geoAdminSearchUrl', () => {
  it('builds a locations search with the query encoded', () => {
    const url = geoAdminSearchUrl('La Chaux-de-Fonds')
    expect(url).toContain('api3.geo.admin.ch')
    expect(url).toContain('type=locations')
    expect(url).toContain('searchText=La+Chaux-de-Fonds')
  })
})

describe('parseGeoAdminResults', () => {
  it('extracts locations and strips markup from labels', () => {
    const json = {
      results: [
        { attrs: { label: '<b>Bern</b>', lat: 46.948, lon: 7.447 } },
        { attrs: { label: 'Ittigen (BE)', lat: 46.97, lon: 7.48 } },
      ],
    }
    expect(parseGeoAdminResults(json)).toEqual([
      { label: 'Bern', lat: 46.948, lon: 7.447 },
      { label: 'Ittigen (BE)', lat: 46.97, lon: 7.48 },
    ])
  })

  it('skips malformed entries and tolerates junk input', () => {
    expect(parseGeoAdminResults(null)).toEqual([])
    expect(parseGeoAdminResults('nope')).toEqual([])
    expect(parseGeoAdminResults({ results: 'nope' })).toEqual([])
    expect(
      parseGeoAdminResults({ results: [{ attrs: { label: 'x' } }, {}, null] }),
    ).toEqual([])
  })
})

describe('stripHtmlTags', () => {
  it('removes tags and trims', () => {
    expect(stripHtmlTags(' <b>4112 - Flüh</b> ')).toBe('4112 - Flüh')
    expect(stripHtmlTags('plain')).toBe('plain')
  })
})
