import { describe, expect, it } from 'vitest'
import { byPinnedThenNewest, listedPosts, matchesQuery, postsToNotify, tagsOf } from './blog'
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
  related: [],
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

describe('postsToNotify', () => {
  it('announces the listed posts with a notify for their first two weeks, newest first', () => {
    const posts = [
      post('quiet', { published: '2026-11-20' }),
      post('older', { published: '2026-11-08', notify: 'N.' }),
      post('newer', { published: '2026-11-20', notify: 'N.' }),
      post('gone', { published: '2026-11-07', notify: 'N.' }),
      post('unlisted', { published: '2026-11-20', notify: 'N.', visibility: 'unlisted' }),
      post('scheduled', { published: '2026-11-22', notify: 'N.' }),
    ]
    expect(postsToNotify(posts, '2026-11-21').map((p) => p.slug)).toEqual(['newer', 'older'])
  })
})
