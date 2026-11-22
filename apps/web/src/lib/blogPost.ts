// The blog's file formats, read both by the app and by the build (the
// `blog` plugin in vite.config.ts), which fails on a malformed post or
// author. So this module imports nothing of the app's but the front matter
// parser, which imports nothing either.
//
// A post is a Markdown file under src/content/blog, named after its slug
// (its path, /blog/<slug>):
//
//   ---
//   title: Why 441 is harder than it looks
//   summary: One plain sentence, for the index, the home page and previews.
//   published: 2026-11-21
//   updated: 2026-12-03
//   author: gottschali
//   tags: [theory, async]
//   pinned: true
//   visibility: public
//   ---
//
//   The post, below its title (which the page shows from the front matter).
//
// `author` is one username, or a list of them for a post written
// together: `author: [gottschali, someone]`, in the order the byline
// names them. `updated`, `tags`, `pinned` and `termIcons` are optional; `termIcons:
// true` puts each glossary word's icon before it in the text. `visibility` is private
// (the default: a draft, shown only by the dev server), unlisted (reached
// by its link, listed nowhere) or public.
//
// An author is a file under src/content/blog/authors, named after their
// account's username:
//
//   ---
//   name: Gottschali
//   bio: One plain sentence, on the author's page.
//   ---

import { parseFrontMatter, parseList, type FrontMatter } from './frontMatter'

export const visibilities = ['private', 'unlisted', 'public'] as const
export type Visibility = (typeof visibilities)[number]

/** A post as the index, the home page and its own header need it: no body. */
export interface BlogPostInfo {
  /** The file name without .md, and the post's path segment. */
  slug: string
  title: string
  /** One plain sentence. */
  summary: string
  /** The day it is published, as YYYY-MM-DD. Hidden before then. */
  published: string
  /** The day it was last changed, as YYYY-MM-DD, if it was. */
  updated?: string
  /**
   * Who wrote it, in the order the byline names them: usernames, each a
   * file under src/content/blog/authors. At least one.
   */
  authors: string[]
  tags: string[]
  /** Listed before the others, on the index and the home page. */
  pinned: boolean
  /** Each glossary word's icon before it in the text, where its term has one. */
  termIcons: boolean
  visibility: Visibility
  /** Minutes to read the body, at least one. */
  readingMinutes: number
}

/** A post with its Markdown below the front matter. */
export interface BlogPost extends BlogPostInfo {
  body: string
}

export interface BlogAuthor {
  /** The account's username, and the author page's path segment. */
  username: string
  name: string
  /** One plain sentence. */
  bio: string
}

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/
const TAG = SLUG
// As the users table allows them (migration 00015).
const USERNAME = /^[A-Za-z0-9_.-]{4,20}$/
const DATE = /^\d{4}-\d{2}-\d{2}$/
const POST_KEYS = [
  'title',
  'summary',
  'published',
  'updated',
  'author',
  'tags',
  'pinned',
  'termIcons',
  'visibility',
]
const AUTHOR_KEYS = ['name', 'bio']
const WORDS_PER_MINUTE = 200

/** Whether text is plain: no math, code, HTML, emphasis or links. */
const isPlain = (text: string) => !/[$`<>]|\*\*|\]\(/.test(text)

/** Whether a YYYY-MM-DD string is a day that exists (no 2026-02-30). */
function isDay(value: string): boolean {
  if (!DATE.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
}

/** Minutes to read some Markdown, at least one. */
export function readingMinutes(markdown: string): number {
  const words = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .split(/\s+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word)).length
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE))
}

function readFrontMatter(source: string, keys: string[], fail: (message: string) => never) {
  let parsed: FrontMatter
  try {
    parsed = parseFrontMatter(source, keys)
  } catch (error) {
    return fail((error as Error).message)
  }
  return parsed
}

/**
 * Reads one post's file, throwing an error that names the file and what is
 * wrong with it.
 */
export function parseBlogPost(slug: string, source: string): BlogPost {
  const fail = (message: string): never => {
    throw new Error(`blog/${slug}.md: ${message}`)
  }
  if (!SLUG.test(slug)) fail('the file name must be lower-case words joined by hyphens')
  const { fields, body: rawBody } = readFrontMatter(source, POST_KEYS, fail)
  const required = (key: string) => {
    const value = fields.get(key) ?? fail(`"${key}" is missing`)
    if (value === '') fail(`"${key}" is empty`)
    return value
  }

  const title = required('title')
  const summary = required('summary')
  if (!isPlain(summary)) fail('"summary" is plain text: no Markdown, HTML or math')

  const published = required('published')
  if (!isDay(published)) fail('"published" must be a day, as YYYY-MM-DD')
  const updated = fields.get('updated')
  if (updated !== undefined) {
    if (!isDay(updated)) fail('"updated" must be a day, as YYYY-MM-DD')
    if (updated <= published) fail('"updated" must be after "published"')
  }

  const authorField = required('author')
  let authors = [authorField]
  if (authorField.startsWith('[')) {
    try {
      authors = parseList('author', authorField)
    } catch (error) {
      fail((error as Error).message)
    }
    if (authors.length === 0) fail('"author" is empty')
  }
  if (!authors.every((author) => USERNAME.test(author)))
    fail('"author" must be a username, or a list of them')
  if (new Set(authors).size !== authors.length) fail('"author" names an author twice')

  let tags: string[] = []
  const tagList = fields.get('tags')
  if (tagList !== undefined) {
    try {
      tags = parseList('tags', tagList)
    } catch (error) {
      fail((error as Error).message)
    }
    const bad = tags.find((tag) => !TAG.test(tag))
    if (bad !== undefined) fail(`tag "${bad}" must be lower-case words joined by hyphens`)
    if (new Set(tags).size !== tags.length) fail('"tags" names a tag twice')
  }

  const flag = (key: string) => {
    const value = fields.get(key) ?? 'false'
    if (value !== 'true' && value !== 'false') fail(`"${key}" must be true or false`)
    return value === 'true'
  }
  const pinned = flag('pinned')
  const termIcons = flag('termIcons')

  const visibility = (fields.get('visibility') ?? 'private') as Visibility
  if (!visibilities.includes(visibility))
    fail(`"visibility" must be one of ${visibilities.join(', ')}`)

  const body = rawBody.trim()
  if (body === '') fail('the post has no text below its front matter')

  return {
    slug,
    title,
    summary,
    published,
    ...(updated === undefined ? {} : { updated }),
    authors,
    tags,
    pinned,
    termIcons,
    visibility,
    readingMinutes: readingMinutes(body),
    body,
  }
}

/**
 * Reads one author's file, throwing an error that names the file and what
 * is wrong with it.
 */
export function parseBlogAuthor(username: string, source: string): BlogAuthor {
  const fail = (message: string): never => {
    throw new Error(`blog/authors/${username}.md: ${message}`)
  }
  if (!USERNAME.test(username)) fail('the file name must be a username')
  const { fields, body } = readFrontMatter(source, AUTHOR_KEYS, fail)
  const name = fields.get('name') ?? fail('"name" is missing')
  const bio = fields.get('bio') ?? fail('"bio" is missing')
  if (name === '') fail('"name" is empty')
  if (bio === '') fail('"bio" is empty')
  if (!isPlain(bio)) fail('"bio" is plain text: no Markdown, HTML or math')
  if (body.trim() !== '') fail('an author has front matter only')
  return { username, name, bio }
}

/** Throws for a post with an author who has no file. */
export function checkBlog(posts: BlogPostInfo[], authors: BlogAuthor[]) {
  const known = new Set(authors.map((author) => author.username))
  for (const post of posts)
    for (const author of post.authors)
      if (!known.has(author))
        throw new Error(
          `blog/${post.slug}.md: no author "${author}" (add blog/authors/${author}.md)`,
        )
}
