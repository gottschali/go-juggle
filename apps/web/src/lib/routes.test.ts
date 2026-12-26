import { describe, expect, it } from 'vitest'
import { legacyResourceHref, trickHref } from './routes'

describe('trickHref', () => {
  it('names the list and the prop only where they matter', () => {
    expect(trickHref('a')).toBe('/apps/tricks/a')
    expect(trickHref('a', 'b')).toBe('/apps/tricks/a?fromList=b')
    expect(trickHref('a', undefined, 'clubs')).toBe('/apps/tricks/a?prop=clubs')
    expect(trickHref('a', 'b', 'rings')).toBe('/apps/tricks/a?fromList=b&prop=rings')
  })
})

describe('legacyResourceHref', () => {
  it('maps the old query parameters to paths', () => {
    expect(legacyResourceHref('?trick=a')).toBe('/apps/tricks/a')
    expect(legacyResourceHref('?list=b')).toBe('/apps/lists/b')
    // Projects became lists, keeping their ids.
    expect(legacyResourceHref('?project=c')).toBe('/apps/lists/c')
    expect(legacyResourceHref('?session=d')).toBe('/apps/practice-log/sessions/d')
  })

  it('leaves other URLs alone', () => {
    expect(legacyResourceHref('')).toBeNull()
    expect(legacyResourceHref('?view=temporary')).toBeNull()
  })
})
