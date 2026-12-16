// The blog's file formats, read both by the app and by the build (the
// `blog` plugin in vite.config.ts), which fails on a malformed post or
// author. So this module imports nothing of the app's but the front matter
// parser, which imports nothing either (and marked, to find a post's
// images).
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
//   image: images/why-441/cover.webp
//   imageAlt: The ladder diagram of 441, its 4s crossing
//   imageCredit: Drawn by [the author](https://example.com), CC BY 4.0
//   notify: One plain sentence for the header's notifications.
//   related: [/changelog, /help/plans, /blog/welcome, app:generator]
//   ---
//
//   The post, below its title (which the page shows from the front matter).
//   ![The state graph of 441](images/why-441/states.webp)
//
// Images are files under src/content/blog/images, by convention a folder
// per post, written as paths relative to src/content/blog: the cover
// (`image`, shown above the title and on the post's card, with `imageAlt`
// describing it, and optionally `imageCredit`, a line under it on the
// post's page whose only Markdown is links and emphasis) and any image in
// the text. The build bundles each one a post uses, under a hashed name,
// and fails on one that is missing or over MAX_IMAGE_BYTES; a draft's
// images stay out with it. An image elsewhere (https://...) is left as
// written.
//
// `author` is one author ID, or a list of them for a post written
// together: `author: [gottschali, someone]`, in the order the byline
// names them. `updated`, `tags`, `pinned`, `image`, `termIcons`, `notify`
// and `related` are optional. `termIcons: true` puts each glossary word's
// icon before it in the text. `notify` makes the post a notice in the
// header's bell for its first two weeks, saying that sentence; only a
// public post can have one. `related` are pages to read next, in the app:
// paths, or `app:` links. `visibility` is private
// (the default: a draft, shown only by the dev server), unlisted (reached
// by its link, listed nowhere) or public.
//
// Author IDs and credited names are registered in src/content/blog/authors.ts.

import { Lexer, type Token } from 'marked'
import { parseFrontMatter, parseList, type FrontMatter } from './frontMatter.ts'
import i18next from 'i18next'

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
   * Who wrote it, in the order the byline names them: author IDs from
   * src/content/blog/authors.ts. At least one.
   */
  authors: string[]
  tags: string[]
  /** Listed before the others, on the index and the home page. */
  pinned: boolean
  /** Each glossary word's icon before it in the text, where its term has one. */
  termIcons: boolean
  /**
   * The cover image, above the title and on the post's card: in the file,
   * a path relative to src/content/blog; in the app (`virtual:blog`), the
   * URL the build serves it at.
   */
  image?: string
  /** What the cover shows, for a reader who cannot see it. Given exactly when `image` is. */
  imageAlt?: string
  /** Who made the cover, and its licence: a line under it, links and emphasis allowed. */
  imageCredit?: string
  /** What its notice in the header's bell says, for a post announced there. */
  notify?: string
  /** Pages in the app to read next: paths (/help/plans) or `app:` links. */
  related: string[]
  visibility: Visibility
  /** Minutes to read the body, at least one. */
  readingMinutes: number
}

/** A post with its Markdown below the front matter. */
export interface BlogPost extends BlogPostInfo {
  body: string
}

export interface BlogAuthor {
  /** The path segment and the ID used in post front matter. */
  id: string
  name: string
  /** Optional Go Juggle account associated with this author. */
  profileUsername?: string
}

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/
const TAG = SLUG
// As the users table allows them (migration 00015).
const AUTHOR_ID = /^[A-Za-z0-9_.-]{4,20}$/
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
  'image',
  'imageAlt',
  'imageCredit',
  'notify',
  'related',
]
const WORDS_PER_MINUTE = 200
// As long as an announcement's title may be (migration 00035).
const MAX_NOTIFY = 120
// A path in the app, or an `app:` link (appRegistry's appHref).
const RELATED = /^(\/[\w\-./?=&#%]*|app:[a-z0-9-]+([?#]\S*)?)$/
/** The largest image a post may use: enough for a sharp full-width photo as WebP. */
export const MAX_IMAGE_BYTES = 500 * 1024
const IMAGE = /\.(avif|webp|png|jpe?g|gif|svg)$/i

/** Whether an image's path is one of the blog's own files, not one elsewhere. */
export const isLocalImage = (href: string) => !/^([a-z][a-z0-9+.-]*:|\/|#)/i.test(href)

/**
 * The problem with a local image's path, or undefined: it must stay inside
 * src/content/blog/images and name an image file.
 */
export function imagePathProblem(href: string): string | undefined {
  if (!href.startsWith('images/') || href.split('/').includes('..'))
    return i18next.t(
      'blog.imageHrefMustBeAPathInImagesLike',
      'image "{{href}}" must be a path in images/, like images/<slug>/cover.webp',
      { href },
    )
  if (!IMAGE.test(href))
    return i18next.t(
      'blog.imageHrefMustBeAvifWebpPngJpgGifOrSvg',
      'image "{{href}}" must be .avif, .webp, .png, .jpg, .gif or .svg',
      { href },
    )
  return undefined
}

/** The blog's own images a post's text shows (![alt](path)), each once, in order. */
export function localImages(markdown: string): string[] {
  const found = new Set<string>()
  walkTokens(new Lexer().lex(markdown), (token) => {
    if (token.type === 'image' && isLocalImage(token.href)) found.add(token.href)
  })
  return [...found]
}

/** Calls visit on every token, those inside lists and tables too. */
function walkTokens(tokens: Token[], visit: (token: Token) => void) {
  for (const token of tokens) {
    visit(token)
    const children = [
      ...('tokens' in token && token.tokens ? token.tokens : []),
      ...('items' in token && Array.isArray(token.items) ? token.items : []),
      ...('header' in token && Array.isArray(token.header) ? token.header : []),
      ...('rows' in token && Array.isArray(token.rows) ? token.rows.flat() : []),
    ] as Token[]
    walkTokens(children, visit)
  }
}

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
  if (!SLUG.test(slug))
    fail(
      i18next.t(
        'shared.theFileNameMustBeLowercaseWordsJoinedBy',
        'the file name must be lower-case words joined by hyphens',
      ),
    )
  const { fields, body: rawBody } = readFrontMatter(source, POST_KEYS, fail)
  const required = (key: string) => {
    const value =
      fields.get(key) ?? fail(i18next.t('blog.keyIsMissing', '"{{key}}" is missing', { key }))
    if (value === '') fail(i18next.t('blog.keyIsEmpty', '"{{key}}" is empty', { key }))
    return value
  }

  const title = required('title')
  const summary = required('summary')
  if (!isPlain(summary))
    fail(
      i18next.t(
        'blog.summaryIsPlainTextNoMarkdownHtmlOrMath',
        '"summary" is plain text: no Markdown, HTML or math',
      ),
    )

  const published = required('published')
  if (!isDay(published))
    fail(
      i18next.t('blog.publishedMustBeADayAsYyyymmdd', '"published" must be a day, as YYYY-MM-DD'),
    )
  const updated = fields.get('blog.updated')
  if (updated !== undefined) {
    if (!isDay(updated))
      fail(i18next.t('blog.updatedMustBeADayAsYyyymmdd', '"updated" must be a day, as YYYY-MM-DD'))
    if (updated <= published)
      fail(i18next.t('blog.updatedMustBeAfterPublished', '"updated" must be after "published"'))
  }

  const authorField = required('author')
  let authors = [authorField]
  if (authorField.startsWith('[')) {
    try {
      authors = parseList('author', authorField)
    } catch (error) {
      fail((error as Error).message)
    }
    if (authors.length === 0) fail(i18next.t('blog.authorIsEmpty', '"author" is empty'))
  }
  if (!authors.every((author) => AUTHOR_ID.test(author)))
    fail(
      i18next.t(
        'blog.authorMustBeAnAuthorIdOrAListOfThem',
        '"author" must be an author ID, or a list of them',
      ),
    )
  if (new Set(authors).size !== authors.length)
    fail(i18next.t('blog.authorNamesAnAuthorTwice', '"author" names an author twice'))

  /** A list key's entries, none when it is missing; each must match valid, none twice. */
  const list = (key: string, valid: RegExp, invalid: (entry: string) => string) => {
    const value = fields.get(key)
    if (value === undefined) return []
    let entries: string[] = []
    try {
      entries = parseList(key, value)
    } catch (error) {
      fail((error as Error).message)
    }
    const bad = entries.find((entry) => !valid.test(entry))
    if (bad !== undefined) fail(invalid(bad))
    if (new Set(entries).size !== entries.length)
      fail(i18next.t('blog.keyNamesAnEntryTwice', '"{{key}}" names an entry twice', { key }))
    return entries
  }

  const tags = list('shared.tags', TAG, (tag) =>
    i18next.t(
      'blog.tagMustBeLowercaseWordsJoinedByHyphens',
      'tag "{{tag}}" must be lower-case words joined by hyphens',
      { tag },
    ),
  )

  const flag = (key: string) => {
    const value = fields.get(key) ?? 'false'
    if (value !== 'true' && value !== 'false')
      fail(i18next.t('blog.keyMustBeTrueOrFalse', '"{{key}}" must be true or false', { key }))
    return value === 'true'
  }
  const pinned = flag('pinned')
  const termIcons = flag('termIcons')

  const visibility = (fields.get('shared.visibility') ?? 'private') as Visibility
  if (!visibilities.includes(visibility))
    fail(
      i18next.t(
        'blog.visibilityMustBeOneOfVisibilities',
        '"visibility" must be one of {{visibilities}}',
        { visibilities: visibilities.join(', ') },
      ),
    )

  const image = fields.get('image')
  const imageAlt = fields.get('imageAlt')
  if (image !== undefined) {
    if (image === '') fail(i18next.t('blog.imageIsEmpty', '"image" is empty'))
    const problem = imagePathProblem(image)
    if (problem) fail(i18next.t('blog.imageProblem', '"image": {{problem}}', { problem }))
    const alt =
      imageAlt ||
      fail(
        i18next.t(
          'blog.imagealtIsMissingSayWhatTheCoverShows',
          '"imageAlt" is missing: say what the cover shows',
        ),
      )
    if (!isPlain(alt))
      fail(
        i18next.t(
          'blog.imagealtIsPlainTextNoMarkdownHtmlOrMath',
          '"imageAlt" is plain text: no Markdown, HTML or math',
        ),
      )
  } else if (imageAlt !== undefined)
    fail(
      i18next.t(
        'blog.imagealtIsForACoverAddImageToo',
        '"imageAlt" is for a cover: add "image" too',
      ),
    )
  const imageCredit = fields.get('shared.imageCredit')
  if (imageCredit !== undefined) {
    if (image === undefined)
      fail(
        i18next.t(
          'blog.imagecreditIsForACoverAddImageToo',
          '"imageCredit" is for a cover: add "image" too',
        ),
      )
    if (imageCredit === '') fail(i18next.t('blog.imagecreditIsEmpty', '"imageCredit" is empty'))
    if (/[$`<>]/.test(imageCredit))
      fail(
        i18next.t(
          'blog.imagecreditIsALineOfTextLinksAndEmphasis',
          '"imageCredit" is a line of text: links and emphasis only, no HTML, code or math',
        ),
      )
  }

  const notify = fields.get('notify')
  if (notify !== undefined) {
    if (notify === '') fail(i18next.t('blog.notifyIsEmpty', '"notify" is empty'))
    if (!isPlain(notify))
      fail(
        i18next.t(
          'blog.notifyIsPlainTextNoMarkdownHtmlOrMath',
          '"notify" is plain text: no Markdown, HTML or math',
        ),
      )
    if (notify.length > MAX_NOTIFY)
      fail(
        i18next.t(
          'blog.notifyIsLongerThanMaxNotifyCharacters',
          '"notify" is longer than {{MAX_NOTIFY}} characters',
          { MAX_NOTIFY },
        ),
      )
    if (visibility !== 'public')
      fail(i18next.t('blog.onlyAPublicPostCanNotify', 'only a public post can "notify"'))
  }

  const related = list('shared.related', RELATED, (link) =>
    i18next.t(
      'blog.relatedLinkMustBeAPathInTheAppHelpOrAn',
      'related "{{link}}" must be a path in the app (/help) or an app: link',
      { link },
    ),
  )

  const body = rawBody.trim()
  if (body === '')
    fail(
      i18next.t(
        'blog.thePostHasNoTextBelowItsFrontMatter',
        'the post has no text below its front matter',
      ),
    )
  for (const href of localImages(body)) {
    const problem = imagePathProblem(href)
    if (problem) fail(problem)
  }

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
    ...(image === undefined ? {} : { image, imageAlt }),
    ...(imageCredit === undefined ? {} : { imageCredit }),
    ...(notify === undefined ? {} : { notify }),
    related,
    readingMinutes: readingMinutes(body),
    body,
  }
}

/**
 * Throws for a post with an unregistered author, or with a related link into
 * the blog that leads nowhere: to a post or author there is none of, or
 * (from a post that is not a draft) to a draft, which a build leaves out.
 * A link to a post may name one of its headings (#anchor).
 */
export function checkBlog(posts: BlogPostInfo[], authors: BlogAuthor[]) {
  const known = new Set(authors.map((author) => author.id))
  const bySlug = new Map(posts.map((post) => [post.slug, post]))
  for (const post of posts) {
    const fail = (message: string): never => {
      throw new Error(`blog/${post.slug}.md: ${message}`)
    }
    for (const author of post.authors)
      if (!known.has(author))
        fail(
          i18next.t(
            'blog.noAuthorAddAnEntryInBlogauthorsts',
            'no author "{{author}}" (add an entry in blog/authors.ts)',
            { author },
          ),
        )
    for (const link of post.related) {
      if (link !== '/blog' && !link.startsWith('/blog/') && !link.startsWith('/blog?')) continue
      if (/^\/blog(\?tag=[a-z0-9-]+)?$/.test(link)) continue
      const username = /^\/blog\/authors\/([^/?#]+)$/.exec(link)?.[1]
      if (username !== undefined) {
        if (!known.has(username))
          fail(i18next.t('blog.relatedLinkIsNoAuthor', 'related "{{link}}" is no author', { link }))
        continue
      }
      const slug = /^\/blog\/([a-z0-9-]+)(#[\w-]+)?$/.exec(link)?.[1]
      const target = slug === undefined ? undefined : bySlug.get(slug)
      if (!target)
        fail(i18next.t('blog.relatedLinkIsNoPost', 'related "{{link}}" is no post', { link }))
      if (target!.visibility === 'private' && post.visibility !== 'private')
        fail(i18next.t('blog.relatedLinkIsADraft', 'related "{{link}}" is a draft', { link }))
    }
  }
}
