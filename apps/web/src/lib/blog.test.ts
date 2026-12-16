import { describe, expect, it, vi } from 'vitest'
import {
  byPinnedThenNewest,
  listedPosts,
  matchesQuery,
  postsToNotify,
  publishedPostsByProfile,
  tagsOf,
} from './blog'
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
      post('shared.new', { published: '2026-11-01' }),
      post('blog.pinned', { published: '2025-01-01', pinned: true }),
      post('blog.unlisted', { visibility: 'unlisted' }),
    ]
    expect(listedPosts(posts, '2026-11-21').map((p) => p.slug)).toEqual(['pinned', 'new', 'old'])
  })
})

describe('draft visibility', () => {
  it('lists drafts and scheduled posts in dev and previews unlisted posts on request', () => {
    const posts = [
      post('draft', { visibility: 'private' }),
      post('shared.scheduled', { published: '2026-11-22' }),
      post('blog.unlisted', { visibility: 'unlisted' }),
    ]
    try {
      vi.stubEnv('DEV', true)
      expect(listedPosts(posts, '2026-11-21').map(({ slug }) => slug)).toEqual([
        'scheduled',
        'draft',
      ])
      expect(listedPosts(posts, '2026-11-21', true).map(({ slug }) => slug)).toEqual([
        'scheduled',
        'draft',
        'unlisted',
      ])
      vi.stubEnv('DEV', false)
      expect(listedPosts(posts, '2026-11-21', true)).toEqual([])
    } finally {
      vi.unstubAllEnvs()
    }
  })
})

describe('publishedPostsByProfile', () => {
  it('includes co-authored posts and skips drafts, unlisted posts and future posts', () => {
    const posts = [
      post('solo', { authors: ['alig'] }),
      post('together', { authors: ['someone', 'alig'], published: '2026-11-21' }),
      post('shared.guest', { authors: ['someone'] }),
      post('draft', { authors: ['alig'], visibility: 'private' }),
      post('blog.unlisted', { authors: ['alig'], visibility: 'unlisted' }),
      post('shared.scheduled', { authors: ['alig'], published: '2026-11-22' }),
    ]
    expect(publishedPostsByProfile('AliG', posts, '2026-11-21').map(({ slug }) => slug)).toEqual([
      'together',
      'solo',
    ])
    expect(publishedPostsByProfile('someone', posts, '2026-11-21')).toEqual([])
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
      post('blog.unlisted', { published: '2026-11-20', notify: 'N.', visibility: 'unlisted' }),
      post('shared.scheduled', { published: '2026-11-22', notify: 'N.' }),
    ]
    expect(postsToNotify(posts, '2026-11-21').map((p) => p.slug)).toEqual(['newer', 'older'])
  })
})
