import { describe, expect, it } from 'vitest'
import { checkBlog, parseBlogAuthor, parseBlogPost, readingMinutes } from './blogPost'

const file = (frontMatter: string, body = '\nText.\n') => `---\n${frontMatter}\n---\n${body}`
const minimal = 'title: T\nsummary: S.\npublished: 2026-11-21\nauthor: gottschali'

describe('parseBlogPost', () => {
  it('reads the front matter and the body', () => {
    expect(
      parseBlogPost(
        'first-post',
        file(
          `${minimal}\nupdated: 2026-12-03\ntags: [news, theory]\npinned: true\ntermIcons: true\nvisibility: public`,
        ),
      ),
    ).toEqual({
      slug: 'first-post',
      title: 'T',
      summary: 'S.',
      published: '2026-11-21',
      updated: '2026-12-03',
      authors: ['gottschali'],
      tags: ['news', 'theory'],
      pinned: true,
      termIcons: true,
      visibility: 'public',
      readingMinutes: 1,
      body: 'Text.',
    })
  })

  it('reads several authors, in their order', () => {
    const post = parseBlogPost('post', file(minimal.replace('gottschali', '[someone, gottschali]')))
    expect(post.authors).toEqual(['someone', 'gottschali'])
  })

  it('is a private, unpinned draft without tags by default', () => {
    const post = parseBlogPost('draft', file(minimal))
    expect(post).toMatchObject({
      tags: [],
      pinned: false,
      termIcons: false,
      visibility: 'private',
    })
    expect(post).not.toHaveProperty('updated')
  })

  it.each([
    ['First', file(minimal), 'file name'],
    ['post', file('summary: S.\npublished: 2026-11-21\nauthor: gottschali'), '"title" is missing'],
    ['post', file(`${minimal}\nsee: x`), 'unknown key "see"'],
    ['post', file(minimal.replace('S.', '**S**')), 'plain text'],
    ['post', file(minimal.replace('2026-11-21', '21.11.2026')), '"published" must be a day'],
    ['post', file(minimal.replace('2026-11-21', '2026-02-30')), '"published" must be a day'],
    ['post', file(`${minimal}\nupdated: 2026-11-21`), '"updated" must be after'],
    ['post', file(minimal.replace('gottschali', 'a b')), '"author" must be a username'],
    ['post', file(minimal.replace('gottschali', '[gottschali, a b]')), 'must be a username'],
    ['post', file(minimal.replace('gottschali', '[]')), '"author" is empty'],
    ['post', file(minimal.replace('gottschali', '[gottschali, gottschali]')), 'twice'],
    ['post', file(`${minimal}\ntags: news`), 'list in brackets'],
    ['post', file(`${minimal}\ntags: [News]`), 'tag "News"'],
    ['post', file(`${minimal}\ntags: [a, a]`), 'twice'],
    ['post', file(`${minimal}\npinned: yes`), '"pinned" must be true or false'],
    ['post', file(`${minimal}\nvisibility: hidden`), '"visibility" must be one of'],
    ['post', file(minimal, '\n'), 'no text'],
  ])('rejects %s with %#', (slug, source, message) => {
    expect(() => parseBlogPost(slug, source)).toThrow(message)
  })
})

describe('readingMinutes', () => {
  it('counts words at 200 a minute, at least one, leaving out code blocks', () => {
    expect(readingMinutes('word')).toBe(1)
    expect(readingMinutes('word '.repeat(1000))).toBe(5)
    expect(readingMinutes(`${'word '.repeat(200)}\n\`\`\`\n${'code '.repeat(1000)}\n\`\`\``)).toBe(
      1,
    )
  })
})

describe('parseBlogAuthor', () => {
  it('reads the name and bio', () => {
    expect(parseBlogAuthor('gottschali', file('name: G\nbio: B.', ''))).toEqual({
      username: 'gottschali',
      name: 'G',
      bio: 'B.',
    })
  })

  it.each([
    ['a b', file('name: G\nbio: B.', ''), 'file name'],
    ['gottschali', file('name: G', ''), '"bio" is missing'],
    ['gottschali', file('name: G\nbio: B.'), 'front matter only'],
  ])('rejects %s with %#', (username, source, message) => {
    expect(() => parseBlogAuthor(username, source)).toThrow(message)
  })
})

describe('checkBlog', () => {
  const post = parseBlogPost('post', file(minimal))
  it('accepts posts whose authors have files', () => {
    expect(() =>
      checkBlog([post], [{ username: 'gottschali', name: 'G', bio: 'B.' }]),
    ).not.toThrow()
  })
  it('rejects a post by an unknown author', () => {
    expect(() => checkBlog([post], [])).toThrow('no author "gottschali"')
  })
  it('rejects a post with one unknown author among several', () => {
    const together = parseBlogPost(
      'post',
      file(minimal.replace('gottschali', '[gottschali, someone]')),
    )
    expect(() => checkBlog([together], [{ username: 'gottschali', name: 'G', bio: 'B.' }])).toThrow(
      'no author "someone"',
    )
  })
})
