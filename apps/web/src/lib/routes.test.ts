import { describe, expect, it } from 'vitest'
import { legacyResourceHref } from './routes'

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
