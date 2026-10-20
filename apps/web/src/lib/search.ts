import type { ComboboxItem, ComboboxParsedItem, OptionsFilter } from '@mantine/core'
import { matchesRotation } from './siteswapNotation'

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

/** A Mantine Select/MultiSelect `filter` that matches options with matchesOption. */
export const looseOptionsFilter: OptionsFilter = ({ options, search }) =>
  options.flatMap<ComboboxParsedItem>((item) => {
    if ('group' in item) {
      const items = item.items.filter((o: ComboboxItem) => matchesOption(o.label, search))
      return items.length > 0 ? [{ ...item, items }] : []
    }
    return matchesOption(item.label, search) ? [item] : []
  })
