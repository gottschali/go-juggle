import { describe, expect, it } from 'vitest'
import { appHref } from '../appRegistry'
import { parseBlogPost } from '../lib/blogPost'
import { relatedLink } from '../lib/blogRelated'
import { embedKind } from '../lib/markdown'

// Every Markdown document bundled with the app: the pages, the help, the
// glossary and the blog. What the build cannot check about them (it knows
// no app ids), checked here.
const documents = import.meta.glob<string>('./**/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
})

const appLinks = (source: string) => [...source.matchAll(/\]\((app:[^)\s]*)/g)].map((m) => m[1])
const fences = (source: string) =>
  [...source.matchAll(/^```([\w-]*)[ \t]*\n([\s\S]*?)^```/gm)].map(([, lang, text]) => ({
    lang,
    text,
  }))

describe.each(Object.entries(documents))('%s', (_file, source) => {
  it('links only to apps there are', () => {
    for (const link of appLinks(source)) expect(appHref(link), link).toBeDefined()
  })

  it('gives each embed one pattern, on one line', () => {
    for (const { lang, text } of fences(source))
      if (embedKind(lang)) expect(text.trim(), `${lang} embed`).toMatch(/^\S+$/)
  })
})

describe('blog posts', () => {
  const posts = Object.entries(documents).filter(([file]) => /^\.\/blog\/[^/]+\.md$/.test(file))
  it.each(posts)('%s names only related pages there are', (file, source) => {
    const post = parseBlogPost(file.slice('./blog/'.length, -'.md'.length), source)
    // relatedLink names a page it knows; one it doesn't stays its path.
    // (The build checks that a related post exists.)
    for (const link of post.related)
      if (!link.startsWith('/blog/')) expect(relatedLink(link)?.label, link).not.toBe(link)
  })
})
