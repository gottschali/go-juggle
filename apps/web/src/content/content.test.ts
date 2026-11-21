import { describe, expect, it } from 'vitest'
import { appHref } from '../appRegistry'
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
