import {
  Marked,
  type MarkedExtension,
  type Token,
  type TokenizerAndRendererExtension,
  type TokenizerExtension,
} from 'marked'
import markedFootnote from 'marked-footnote'
import { appHref } from '../appRegistry'
import { markdownIcons } from '../iconSets'
import { glossaryTerms } from './glossary'
import { termWords } from './glossaryEntry'
import { helpTopicOf } from './help'
import i18next from 'i18next'
import { noun } from './noun'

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

// Where a mention stays plain text: a heading, a link's text, which
// already goes somewhere, or a footnote, which is an aside.
const plainInside = new Set(['heading', 'link', 'footnote'])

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
      // A footnote's text (marked-footnote).
      ...('content' in token && Array.isArray(token.content) ? token.content : []),
    ] as Token[]
    walk(children, visit, inner)
    // A callout's title, which reads as a heading.
    if ('titleTokens' in token && Array.isArray(token.titleTokens))
      walk(token.titleTokens as Token[], visit, true)
  }
}

/** The kinds of callout, as GitHub writes its alerts: `> [!TIP]`. */
export const calloutKinds = ['note', 'tip', 'important', 'warning', 'caution'] as const
export type CalloutKind = (typeof calloutKinds)[number]

const calloutTitle = (kind: CalloutKind): string =>
  ({
    note: i18next.t('help.callout.note'),
    tip: i18next.t('help.callout.tip'),
    important: i18next.t('help.callout.important'),
    warning: i18next.t('help.callout.warning'),
    caution: i18next.t('help.callout.caution'),
  })[kind]

/**
 * A callout: a block quote whose first line names its kind, as GitHub's
 * alerts do, and optionally a title of its own in place of the kind's:
 *
 *   > [!TIP] Try it
 *   > Type other throws into the field below.
 *
 * Its text is any Markdown, an embed included. Drawn as Mantine's light
 * Alert, in the kind's color (calloutColors) and with its icon.
 */
const callout: TokenizerAndRendererExtension = {
  name: 'callout',
  level: 'block',
  start: (src) => src.match(/^ {0,3}> ?\[!/m)?.index,
  tokenizer(src) {
    const match =
      /^ {0,3}> ?\[!(note|tip|important|warning|caution)\][ \t]*([^\n]*)(?:\n|$)((?: {0,3}>[^\n]*(?:\n|$))*)/i.exec(
        src,
      )
    if (!match) return undefined
    const [raw, kind, title, rest] = match
    const token = {
      type: 'callout',
      raw,
      kind: kind.toLowerCase() as CalloutKind,
      titleTokens: [] as Token[],
      tokens: [] as Token[],
    }
    if (title.trim()) this.lexer.inline(title.trim(), token.titleTokens)
    this.lexer.blockTokens(rest.replace(/^ {0,3}> ?/gm, ''), token.tokens)
    return token
  },
  renderer(token) {
    const kind = token.kind as CalloutKind
    const title =
      token.titleTokens.length > 0
        ? this.parser.parseInline(token.titleTokens)
        : escapeHtml(calloutTitle(kind))
    return (
      `<div data-callout="${kind}" role="note">` +
      `<p data-callout-title><span data-markdown-icon="callout-${kind}" aria-hidden="true"></span>${title}</p>` +
      `${this.parser.parse(token.tokens ?? [])}</div>\n`
    )
  },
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

/**
 * The embeds a Markdown document can hold: a fence whose language is one
 * of these, around a siteswap, shows it live rather than as code.
 *
 *   ```animation
 *   531
 *   ```
 *
 * - animation: the pattern's balls and hands, moving, small.
 * - animator: the 3D animator, with its controls. The fence's first line
 *   can set its start, as the Pattern Animator's URL does: ```animator
 *   prop=club dwell=90 (prop, dwell, tempo, speed, preset).
 * - ladder: its ladder diagram, with the diagram's controls.
 * - causal: its causal diagram, likewise.
 * - siteswap-info: an input starting on the pattern, and the info table
 *   for whatever the reader types into it.
 * - swaps: its line diagram, whose landing sites the reader swaps by
 *   picking two throws, with an input to start from another pattern;
 *   ```swaps frozen=true leaves the input out.
 * - rearrange: throws, not yet in an order that juggles, in a field the
 *   reader can change, their average, and an order of them that juggles
 *   when the average is whole.
 */
export const embedKinds = [
  'animation',
  'animator',
  'ladder',
  'causal',
  'siteswap-info',
  'swaps',
  'rearrange',
] as const
export type EmbedKind = (typeof embedKinds)[number]

/**
 * The `key=value` words after an embed's name on a fence's first line, as a
 * query string ("prop=club&dwell=90"), or "" for none. A word that is not a
 * pair is dropped.
 */
export const fenceOptions = (raw: string): string => {
  const info = /^ {0,3}(?:`{3,}|~{3,})([^\n]*)/.exec(raw)?.[1] ?? ''
  return info
    .trim()
    .split(/\s+/)
    .slice(1)
    .filter((word) => /^\w+=[\w.-]+$/.test(word))
    .join('&')
}

/** The embed a fence's language names, or undefined for code. */
export const embedKind = (lang: string | undefined): EmbedKind | undefined =>
  embedKinds.find((kind) => kind === lang?.trim().split(/\s+/)[0])

export interface MarkdownOptions {
  /**
   * The term whose own page this is: its mentions stay plain. Every other
   * glossary word is marked, its first mention in the document only, as
   * `<span data-term="id">`, which MarkdownContent turns into a Term.
   */
  ownTerm?: string
  /** Typesets $inline$ and $$block$$ math; without it, dollars are text. */
  math?: MathRenderer
  /**
   * The document's own images: each path its text writes, to the URL the
   * build serves it at (a blog post's, from the `blog` plugin). Any other
   * image keeps its path.
   */
  images?: Record<string, string>
}

/**
 * One of the app's Markdown documents as HTML, its headings anchored, its
 * glossary words and its links to help articles marked.
 */
export function renderMarkdown(source: string, options: MarkdownOptions = {}): string {
  const markdown = new Marked(
    // GitHub's footnotes: a [^label] in the text is a numbered link to
    // its `[^label]: ...` note, listed under a Notes heading at the end
    // with a link back. A post cites its sources this way.
    markedFootnote({
      description: noun('note', 2, 'title'),
      headingClass: '',
      sectionClass: 'footnotes',
      backRefLabel: i18next.t('help.backText'),
    }),
    {
      renderer: {
        heading({ tokens, depth }) {
          const html = this.parser.parseInline(tokens)
          if (depth === 1) return `<h1>${html}</h1>\n`
          return `<h${depth} id="${headingId(html)}">${html}</h${depth}>\n`
        },
        // An `app:` link goes to the app it names (appHref), plain text for
        // one that names none. A link to a help article is marked, for
        // MarkdownContent to make it one with a preview (HelpPreview); every
        // other link is marked's own.
        link({ href, title, tokens }) {
          const text = this.parser.parseInline(tokens)
          if (href.startsWith('app:')) {
            const to = appHref(href)
            if (!to) {
              if (import.meta.env.DEV) console.error(`Markdown: no app for the link "${href}"`)
              return text
            }
            const titled = title ? ` title="${escapeHtml(title)}"` : ''
            return `<a href="${escapeHtml(to)}"${titled}>${text}</a>`
          }
          // A `siteswap:` link is a pattern named in the text: its link to the
          // info page, with its animation on hover (SiteswapMention).
          if (href.startsWith('siteswap:')) {
            const pattern = href.slice('siteswap:'.length)
            return `<span data-siteswap="${escapeHtml(pattern)}">${text}</span>`
          }
          const topic = helpTopicOf(href)
          if (!topic) return false
          return `<span data-help-link="${escapeHtml(href)}">${text}</span>`
        },
        // An image loads as it nears the screen, from its built URL where
        // the document has one.
        image({ href, title, text }) {
          // An icon reference uses the image syntax, but MarkdownContent
          // renders the registered icon inline beside its label.
          if (href.startsWith('icon:')) {
            const name = href.slice('icon:'.length)
            return markdownIcons.has(name)
              ? `<span data-markdown-icon="${escapeHtml(name)}" aria-hidden="true"></span>`
              : escapeHtml(text)
          }
          const src = options.images?.[href] ?? href
          const titled = title ? ` title="${escapeHtml(title)}"` : ''
          return `<img src="${escapeHtml(src)}" alt="${escapeHtml(text)}"${titled} loading="lazy">`
        },
        // A fence naming an embed is a placeholder MarkdownContent renders
        // the embed into; any other fence is code.
        code({ text, lang, raw }) {
          const kind = embedKind(lang)
          if (!kind) return false
          const options = fenceOptions(raw)
          const withOptions = options ? ` data-options="${escapeHtml(options)}"` : ''
          return `<div data-embed="${kind}" data-pattern="${escapeHtml(text.trim())}"${withOptions}></div>\n`
        },
      },
      extensions: [
        callout,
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
    },
  )
  return markdown.parse(source, { async: false })
}

/** HTML whose links to other sites open in a new tab, leaving the app where it is. */
export const linksOutInNewTab = (html: string) =>
  html.replaceAll('<a href="http', '<a target="_blank" rel="noreferrer" href="http')

/**
 * One line of the app's own Markdown as HTML, without a paragraph around
 * it: a cover's credit. Links and emphasis only; nothing is marked.
 */
export const renderInlineMarkdown = (source: string): string =>
  linksOutInNewTab(new Marked().parseInline(source, { async: false }))

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
