import { Marked, type MarkedExtension, type Token, type TokenizerExtension } from 'marked'
import { glossaryTerms } from './glossary'
import { termWords } from './glossaryEntry'
import { helpTopicOf } from './help'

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

// Every glossary word, longest first so "state graph" wins over "state";
// a space in one matches any run of whitespace, a line break included.
const termIds = new Map(
  glossaryTerms.flatMap((term) => termWords(term).map((word) => [word.toLowerCase(), term.id])),
)
const termPattern = [...termIds.keys()]
  .sort((a, b) => b.length - a.length)
  .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+'))
  .join('|')
// A whole word, after up to two "!"s: "!prime" is the word without its
// tooltip, "!!prime" the text "!prime".
const termRegex = (anchored: boolean) =>
  new RegExp(
    `${anchored ? '^' : ''}(?<![\\p{L}\\p{N}!])(!{0,2})(${termPattern})(?![\\p{L}\\p{N}])`,
    'iu',
  )
const termAnywhere = termRegex(false)
const termAtStart = termRegex(true)

const glossaryTerm: TokenizerExtension = {
  name: 'glossaryTerm',
  level: 'inline',
  start: (src) => {
    const index = src.search(termAnywhere)
    return index < 0 ? undefined : index
  },
  tokenizer: (src) => {
    const match = termAtStart.exec(src)
    if (!match) return undefined
    const [raw, bangs, word] = match
    if (bangs !== '') return { type: 'text', raw, text: bangs.slice(1) + word }
    const id = termIds.get(word.toLowerCase().replace(/\s+/g, ' '))
    return { type: 'glossaryTerm', raw, text: word, id }
  },
}

// Where a mention stays plain text: a heading, or a link's text, which
// already goes somewhere.
const plainInside = new Set(['heading', 'link'])

/** Calls visit on every token, with whether it sits in a heading or link. */
function walk(tokens: Token[], visit: (token: Token, plain: boolean) => void, plain = false) {
  for (const token of tokens) {
    visit(token, plain)
    const inner = plain || plainInside.has(token.type)
    const children = [
      ...('tokens' in token && token.tokens ? token.tokens : []),
      ...('items' in token && Array.isArray(token.items) ? token.items : []),
      ...('header' in token && Array.isArray(token.header) ? token.header : []),
      ...('rows' in token && Array.isArray(token.rows) ? token.rows.flat() : []),
    ] as Token[]
    walk(children, visit, inner)
  }
}

/** Typesets TeX, in a line or (display) as a block of its own. */
export type MathRenderer = (tex: string, display: boolean) => string

const mathExtensions = (render: MathRenderer): MarkedExtension['extensions'] => [
  {
    name: 'mathBlock',
    level: 'block',
    start: (src) => src.match(/^\$\$/m)?.index,
    tokenizer: (src) => {
      const match = /^\$\$\n?([\s\S]+?)\n?\$\$(?:\n+|$)/.exec(src)
      return match ? { type: 'mathBlock', raw: match[0], text: match[1].trim() } : undefined
    },
    renderer: (token) => `${render(token.text, true)}\n`,
  },
  {
    name: 'math',
    level: 'inline',
    start: (src) => {
      const index = src.indexOf('$')
      return index < 0 ? undefined : index
    },
    tokenizer: (src) => {
      const match = /^\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)/.exec(src)
      return match ? { type: 'math', raw: match[0], text: match[1] } : undefined
    },
    renderer: (token) => render(token.text, false),
  },
]

export interface MarkdownOptions {
  /**
   * The term whose own page this is: its mentions stay plain. Every other
   * glossary word is marked, its first mention in the document only, as
   * `<span data-term="id">`, which MarkdownContent turns into a Term.
   */
  ownTerm?: string
  /** Typesets $inline$ and $$block$$ math; without it, dollars are text. */
  math?: MathRenderer
}

/**
 * One of the app's Markdown documents as HTML, its headings anchored, its
 * glossary words and its links to help articles marked.
 */
export function renderMarkdown(source: string, options: MarkdownOptions = {}): string {
  const markdown = new Marked({
    renderer: {
      heading({ tokens, depth }) {
        const html = this.parser.parseInline(tokens)
        if (depth === 1) return `<h1>${html}</h1>\n`
        return `<h${depth} id="${headingId(html)}">${html}</h${depth}>\n`
      },
      // A link to a help article is marked, for MarkdownContent to make it
      // one with a preview (HelpPreview); every other link is marked's own.
      link({ href, tokens }) {
        const topic = helpTopicOf(href)
        if (!topic) return false
        return `<span data-help-link="${escapeHtml(href)}">${this.parser.parseInline(tokens)}</span>`
      },
    },
    extensions: [
      ...(options.math ? (mathExtensions(options.math) ?? []) : []),
      {
        ...glossaryTerm,
        renderer: (token) => `<span data-term="${token.id}">${escapeHtml(token.text)}</span>`,
      },
    ],
    hooks: {
      processAllTokens(tokens) {
        const seen = new Set<string>(options.ownTerm ? [options.ownTerm] : [])
        walk(tokens as Token[], (token, plain) => {
          if (token.type !== 'glossaryTerm') return
          if (plain || seen.has(token.id)) token.type = 'text'
          else seen.add(token.id)
        })
        return tokens
      },
    },
  })
  return markdown.parse(source, { async: false })
}

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
