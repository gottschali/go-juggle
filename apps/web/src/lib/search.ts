import type { ComboboxItem, ComboboxParsedItem, OptionsFilter } from '@mantine/core'
import { matchesRotation } from './siteswapNotation'
import i18next from 'i18next'

const words = (text: string) =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)

/**
 * Whether text matches a search loosely: the search as a whole appears in
 * it, or each word of the search starts a word of it, in any order. So
 * "5 cascade" finds "5b cascade", "cascade 5" too, and "casc" "Cascade".
 * Case and punctuation are ignored; an empty search matches everything.
 */
export function matchesSearch(text: string, search: string): boolean {
  const needle = search.trim().toLowerCase()
  if (!needle) return true
  const haystack = text.toLowerCase()
  if (haystack.includes(needle)) return true
  const textWords = words(text)
  const searchWords = words(needle)
  return searchWords.length > 0 && searchWords.every((s) => textWords.some((w) => w.startsWith(s)))
}

/**
 * matchesSearch, plus the rotations of a label that is bare siteswap
 * notation: a trick kept as 6631 is found by typing 1663.
 */
const matchesOption = (label: string, search: string) =>
  matchesSearch(label, search) || matchesRotation(label, search)

/**
 * matchesOption over a label and over the siteswap it stands for, if any:
 * a trick named "Shower" is found by typing 441 too.
 */
export const matchesLabelOrSiteswap = (
  label: string,
  siteswap: string | null | undefined,
  search: string,
) => matchesOption(label, search) || (!!siteswap && matchesOption(siteswap, search))

/** A Mantine Select/MultiSelect `filter` that matches options with matchesOption. */
export const looseOptionsFilter: OptionsFilter = ({ options, search }) =>
  options.flatMap<ComboboxParsedItem>((item) => {
    if ('group' in item) {
      const items = item.items.filter((o: ComboboxItem) => matchesOption(o.label, search))
      return items.length > 0 ? [{ ...item, items }] : []
    }
    return matchesOption(item.label, search) ? [item] : []
  })

/**
 * A search over patterns that can be read as a regular expression: the
 * trick table's search and the generator's notation filter, so both find
 * the same patterns for the same text.
 */
export interface PatternQuery {
  text: string
  regex: boolean
}

export interface CompiledPatternQuery {
  /** Why a regular expression doesn't compile; null when it does, or isn't one. */
  error: string | null
  /**
   * Whether a pattern matches. As plain text: matchesSearch over the notation
   * and the name, plus the notation's rotations. As a regular expression
   * (ignoring case): a match anywhere in either. A broken one matches nothing.
   */
  matches: (notation: string | null | undefined, name?: string | null) => boolean
}

export function compilePatternQuery({ text, regex }: PatternQuery): CompiledPatternQuery {
  const search = text.trim()
  if (!search) return { error: null, matches: () => true }
  if (regex) {
    let re: RegExp
    try {
      re = new RegExp(search, 'i')
    } catch (err) {
      const error = err instanceof Error ? err.message : i18next.t('app.invalidRegularExpression')
      return { error, matches: () => false }
    }
    return {
      error: null,
      matches: (notation, name) => (!!notation && re.test(notation)) || (!!name && re.test(name)),
    }
  }
  return {
    error: null,
    matches: (notation, name) =>
      (!!notation && (matchesSearch(notation, search) || matchesRotation(notation, search))) ||
      (!!name && matchesSearch(name, search)),
  }
}
