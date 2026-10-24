import { Marked } from 'marked'

/**
 * A heading's anchor: its text in lower case, words joined by hyphens
 * ("Spaced repetition" is #spaced-repetition), so a link can point into a
 * document (/help/plans#spaced-repetition).
 */
export function headingId(text: string): string {
  return text
    .toLowerCase()
    .replace(/<[^>]*>/g, '')
    .replace(/&[a-z]+;|&#\d+;/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

// The app's own Markdown, with an id on every heading below the title.
const markdown = new Marked({
  renderer: {
    heading({ tokens, depth }) {
      const html = this.parser.parseInline(tokens)
      if (depth === 1) return `<h1>${html}</h1>\n`
      return `<h${depth} id="${headingId(html)}">${html}</h${depth}>\n`
    },
  },
})

/** One of the app's Markdown documents as HTML, its headings anchored. */
export function renderMarkdown(source: string): string {
  return markdown.parse(source, { async: false })
}
