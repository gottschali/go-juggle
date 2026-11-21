import terms from 'virtual:glossary'
import type { Icon } from '../icons'
import {
  termWords,
  type GlossaryEntry,
  type GlossaryTerm as GlossaryFileTerm,
} from './glossaryEntry'

/*
 * The glossary: the siteswap words the app uses, each with a one-line
 * definition (the tooltip on the word wherever it appears) and, for some,
 * a longer article on the term's page. The terms are Markdown files under
 * src/content/glossary (lib/glossaryEntry says their format); the build
 * reads and checks them (vite.config.ts), so only the short index is in
 * the bundle up front and each article is loaded with its page
 * (lib/glossaryArticles).
 */

export type { GlossaryEntry }

/** A term as the app has it: its icon, if it has one, the component itself. */
export type GlossaryTerm = Omit<GlossaryFileTerm, 'icon'> & { icon?: Icon }

/** Every term, in alphabetical order of its id. */
export const glossaryTerms: GlossaryTerm[] = terms

const byId = new Map(terms.map((term) => [term.id, term]))

export const glossaryTerm = (id: string): GlossaryTerm | undefined => byId.get(id)

/** The terms whose title or aliases contain the search, titles matching first. */
export function searchGlossary(search: string): GlossaryTerm[] {
  const needle = search.trim().toLowerCase()
  if (needle === '') return []
  const inTitle = terms.filter((term) => term.title.toLowerCase().includes(needle))
  const inAlias = terms.filter(
    (term) =>
      !inTitle.includes(term) && termWords(term).some((w) => w.toLowerCase().includes(needle)),
  )
  return [...inTitle, ...inAlias]
}
