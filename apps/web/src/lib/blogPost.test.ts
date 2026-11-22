import { describe, expect, it } from 'vitest'
import { checkBlog, localImages, parseBlogAuthor, parseBlogPost, readingMinutes } from './blogPost'

const file = (frontMatter: string, body = '\nText.\n') => `---\n${frontMatter}\n---\n${body}`
const minimal = 'title: T\nsummary: S.\npublished: 2026-11-21\nauthor: gottschali'

describe('parseBlogPost', () => {
  it('reads the front matter and the body', () => {
    expect(
      parseBlogPost(
        'first-post',
        file(
          `${minimal}\nupdated: 2026-12-03\ntags: [news, theory]\npinned: true\ntermIcons: true\nvisibility: public\nnotify: New post.\nrelated: [/help/plans, app:generator]`,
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
      notify: 'New post.',
      related: ['/help/plans', 'app:generator'],
      readingMinutes: 1,
      body: 'Text.',
    })
  })

  it('reads several authors, in their order', () => {
    const post = parseBlogPost('post', file(minimal.replace('gottschali', '[someone, gottschali]')))
    expect(post.authors).toEqual(['someone', 'gottschali'])
  })

  it('reads the cover, what it shows and its credit', () => {
    const post = parseBlogPost(
      'post',
      file(
        `${minimal}\nimage: images/post/cover.webp\nimageAlt: The ladder of 441\nimageCredit: By [A](https://a.example), CC BY`,
      ),
    )
    expect(post).toMatchObject({
      image: 'images/post/cover.webp',
      imageAlt: 'The ladder of 441',
      imageCredit: 'By [A](https://a.example), CC BY',
    })
  })

  it('is a private, unpinned draft without tags by default', () => {
    const post = parseBlogPost('draft', file(minimal))
    expect(post).toMatchObject({
      tags: [],
      pinned: false,
      termIcons: false,
      visibility: 'private',
      related: [],
    })
    expect(post).not.toHaveProperty('updated')
    expect(post).not.toHaveProperty('image')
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
    ['post', file(`${minimal}\nimage: images/post/cover.webp`), '"imageAlt" is missing'],
    ['post', file(`${minimal}\nimageAlt: A cover`), 'add "image" too'],
    ['post', file(`${minimal}\nimage: cover.webp\nimageAlt: A`), 'a path in images/'],
    ['post', file(`${minimal}\nimage: images/../x.webp\nimageAlt: A`), 'a path in images/'],
    ['post', file(`${minimal}\nimage: images/post/cover.txt\nimageAlt: A`), 'must be .avif'],
    ['post', file(`${minimal}\nimage: images/p/c.webp\nimageAlt: **A**`), 'plain text'],
    ['post', file(minimal, '\n![A](pictures/a.png)\n'), 'a path in images/'],
    ['post', file(`${minimal}\nimageCredit: By A`), '"imageCredit" is for a cover'],
    [
      'post',
      file(`${minimal}\nimage: images/p/c.webp\nimageAlt: A\nimageCredit: <b>A</b>`),
      'links and emphasis only',
    ],
    ['post', file(`${minimal}\nnotify: New.`), 'only a public post'],
    ['post', file(`${minimal}\nvisibility: public\nnotify: **New**`), 'plain text'],
    ['post', file(`${minimal}\nvisibility: public\nnotify: ${'x'.repeat(121)}`), 'longer than 120'],
    ['post', file(`${minimal}\nrelated: [https://example.com]`), 'a path in the app'],
    ['post', file(`${minimal}\nrelated: [/help, /help]`), '"related" names an entry twice'],
  ])('rejects %s with %#', (slug, source, message) => {
    expect(() => parseBlogPost(slug, source)).toThrow(message)
  })
})

describe('localImages', () => {
  it("lists the blog's own images in the text, each once, leaving out those elsewhere", () => {
    const markdown = [
      '![A](images/p/a.webp) and ![A again](images/p/a.webp "title")',
      '- ![In a list](images/p/b.png)',
      '![Elsewhere](https://example.com/c.png) ![Root](/brand/logo.svg)',
      '```\n![In code](images/p/code.png)\n```',
    ].join('\n\n')
    expect(localImages(markdown)).toEqual(['images/p/a.webp', 'images/p/b.png'])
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
  const author = [{ username: 'gottschali', name: 'G', bio: 'B.' }]
  const relating = (visibility: string, related: string) =>
    parseBlogPost('relating', file(`${minimal}\nvisibility: ${visibility}\nrelated: [${related}]`))
  it('rejects a related post there is none of', () => {
    expect(() => checkBlog([relating('public', '/blog/nope')], author)).toThrow('is no post')
  })
  it.each(['/blog/nope', '/blog/welcom#intro', '/blog/Post', '/blog/post/', '/blog/x/y'])(
    'rejects the related link %s, which leads to no post',
    (link) => {
      expect(() => checkBlog([post, relating('private', link)], author)).toThrow('is no post')
    },
  )
  it('rejects a related author there is none of', () => {
    expect(() => checkBlog([relating('private', '/blog/authors/nobody')], author)).toThrow(
      'is no author',
    )
  })
  it.each(['/blog', '/blog?tag=news', '/blog/post#a-heading', '/blog/authors/gottschali'])(
    'accepts the related link %s',
    (link) => {
      expect(() => checkBlog([post, relating('private', link)], author)).not.toThrow()
    },
  )
  it('lets only a draft point at a draft', () => {
    expect(() => checkBlog([post, relating('public', '/blog/post')], author)).toThrow('is a draft')
    expect(() => checkBlog([post, relating('private', '/blog/post')], author)).not.toThrow()
  })
})
