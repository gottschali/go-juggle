import { describe, expect, it } from 'vitest'
import { byPinnedThenNewest, listedPosts, matchesQuery, tagsOf } from './blog'
import type { BlogPostInfo } from './blogPost'

const post = (slug: string, overrides: Partial<BlogPostInfo> = {}): BlogPostInfo => ({
  slug,
  title: slug,
  summary: 'S.',
  published: '2026-11-01',
  authors: ['gottschali'],
  tags: [],
  pinned: false,
  termIcons: false,
  visibility: 'public',
  readingMinutes: 1,
  ...overrides,
})

describe('listedPosts', () => {
  it('lists pinned posts first, then the newest, and leaves out unlisted ones', () => {
    const posts = [
      post('old', { published: '2026-01-01' }),
      post('new', { published: '2026-11-01' }),
      post('pinned', { published: '2025-01-01', pinned: true }),
      post('unlisted', { visibility: 'unlisted' }),
    ]
    expect(listedPosts(posts, '2026-11-21').map((p) => p.slug)).toEqual(['pinned', 'new', 'old'])
  })
})

describe('byPinnedThenNewest', () => {
  it('breaks a tie on the day by slug', () => {
    expect([post('b'), post('a')].sort(byPinnedThenNewest).map((p) => p.slug)).toEqual(['a', 'b'])
  })
})

describe('tagsOf', () => {
  it('lists the tags, the most used first', () => {
    expect(tagsOf([post('a', { tags: ['x', 'y'] }), post('b', { tags: ['y'] })])).toEqual([
      'y',
      'x',
    ])
  })
})

describe('matchesQuery', () => {
  const found = post('a', { title: 'Why 441', summary: 'Async trivia.', tags: ['theory'] })
  it('needs every word in the title, summary or tags, in any case', () => {
    expect(matchesQuery(found, '441 TRIVIA')).toBe(true)
    expect(matchesQuery(found, 'theory')).toBe(true)
    expect(matchesQuery(found, '')).toBe(true)
    expect(matchesQuery(found, '441 sync5')).toBe(false)
  })
})
