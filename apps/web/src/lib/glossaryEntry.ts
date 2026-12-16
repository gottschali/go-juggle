// The glossary's file format, read both by the app and by the build (the
// `glossary` plugin in vite.config.ts), which fails on a malformed entry.
// So this module imports nothing of the app's but the front matter parser,
// which imports nothing either.
//
// A term is a Markdown file under src/content/glossary, named after its id:
//
//   ---
//   title: State graph
//   aliases: [state graphs, state diagram]
//   short: The graph with a node per state and an edge per throw ...
//   icon: StateGraphIcon
//   ---
//
//   Anything below the front matter is the term's longer article. The
//   icon is optional: an export of src/icons.ts, shown in the tooltip, on
//   the term's page and its Lexicon card.

import { parseFrontMatter, parseList, type FrontMatter } from './frontMatter.ts'
import i18next from 'i18next'

/** A term as the tooltips, the search and the Lexicon need it: no article. */
export interface GlossaryTerm {
  /** The file name without .md, and the term page's path segment. */
  id: string
  title: string
  /** Other spellings that link to the term in Markdown: plurals, synonyms. */
  aliases: string[]
  /** One plain sentence, the tooltip. */
  short: string
  /** Whether there is an article below the front matter. */
  hasMore: boolean
  /** The name of the term's icon, an export of src/icons.ts, if it has one. */
  icon?: string
}

/** A term with its article, Markdown that may hold $math$. */
export interface GlossaryEntry extends GlossaryTerm {
  body: string
}

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/
const KEYS = ['title', 'aliases', 'short', 'icon']
// A semantic icon name, as src/icons.ts exports them: PrimeIcon, ...
const ICON = /^[A-Z][A-Za-z0-9]*Icon$/

/**
 * Reads one term's file, throwing an error that names the file and what
 * is wrong with it.
 */
export function parseGlossaryEntry(id: string, source: string): GlossaryEntry {
  const fail = (message: string): never => {
    throw new Error(`glossary/${id}.md: ${message}`)
  }
  if (!ID.test(id))
    fail(
      i18next.t(
        'shared.theFileNameMustBeLowercaseWordsJoinedBy',
        'the file name must be lower-case words joined by hyphens',
      ),
    )
  let parsed: FrontMatter
  try {
    parsed = parseFrontMatter(source, KEYS)
  } catch (error) {
    return fail((error as Error).message)
  }
  const { fields, body } = parsed

  const title =
    fields.get('shared.title') ?? fail(i18next.t('glossary.titleIsMissing', '"title" is missing'))
  const short =
    fields.get('short') ?? fail(i18next.t('glossary.shortIsMissing', '"short" is missing'))
  if (title === '') fail(i18next.t('glossary.titleIsEmpty', '"title" is empty'))
  if (short === '') fail(i18next.t('glossary.shortIsEmpty', '"short" is empty'))
  // The tooltip shows it as plain text: no math, code, HTML, emphasis or links.
  if (/[$`<>]|\*\*|\]\(/.test(short))
    fail(
      i18next.t(
        'glossary.shortIsPlainTextNoMarkdownHtmlOrMath',
        '"short" is plain text: no Markdown, HTML or math',
      ),
    )

  let aliases: string[] = []
  const list = fields.get('aliases')
  if (list !== undefined) {
    try {
      aliases = parseList('aliases', list)
    } catch (error) {
      fail((error as Error).message)
    }
  }

  const icon = fields.get('shared.icon')
  if (icon !== undefined && !ICON.test(icon))
    fail(
      i18next.t(
        'glossary.iconMustNameAnExportOfSrciconstsSuchAs2',
        '"icon" must name an export of src/icons.ts, such as PrimeIcon',
      ),
    )

  return {
    id,
    title,
    aliases,
    short,
    hasMore: body.trim() !== '',
    ...(icon === undefined ? {} : { icon }),
    body: body.trim(),
  }
}

/** The words a term is found by: its title and its aliases. */
export const termWords = (term: Pick<GlossaryTerm, 'title' | 'aliases'>) => [
  term.title,
  ...term.aliases,
]

/**
 * Checks the terms against each other: a word may name only one term, or
 * a Markdown mention of it could not say which.
 */
export function checkGlossary(terms: GlossaryTerm[]): void {
  const owner = new Map<string, string>()
  for (const term of terms) {
    for (const word of termWords(term)) {
      const key = word.toLowerCase()
      const other = owner.get(key)
      if (other !== undefined && other !== term.id)
        throw new Error(`glossary: "${word}" names both ${other} and ${term.id}`)
      if (other === term.id) throw new Error(`glossary/${term.id}.md: "${word}" is listed twice`)
      owner.set(key, term.id)
    }
  }
}
