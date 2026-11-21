import { describe, expect, it } from 'vitest'
import { relatedLink } from './blogRelated'

describe('relatedLink', () => {
  it('names a post, a page, a help article and an app by their titles', () => {
    expect(relatedLink('/blog/welcome')).toEqual({
      to: '/blog/welcome',
      label: 'Welcome to the blog',
    })
    expect(relatedLink('/changelog')).toEqual({ to: '/changelog', label: 'Changelog' })
    expect(relatedLink('/jif')).toEqual({ to: '/jif', label: 'JIF' })
    expect(relatedLink('/blog/welcome#ai-policy')).toEqual({
      to: '/blog/welcome#ai-policy',
      label: 'Welcome to the blog',
    })
    expect(relatedLink('/blog/authors/alig')?.label).toBe('alig')
    expect(relatedLink('/help/plans')?.label).toBe('Plans and routines')
    expect(relatedLink('app:info?pattern=(4,2x)(2x,4)')).toEqual({
      to: '/apps/info?pattern=(4,2x)(2x,4)',
      label: 'Siteswap Info',
    })
  })

  it('leaves out a post there is none of yet', () => {
    expect(relatedLink('/blog/not-out-yet')).toBeUndefined()
  })

  it('keeps a page it cannot name as its path', () => {
    expect(relatedLink('/somewhere')).toEqual({ to: '/somewhere', label: '/somewhere' })
  })
})
