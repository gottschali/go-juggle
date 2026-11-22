// Front matter: the `key: value` lines between --- lines that open some of
// the app's Markdown files (the glossary's terms, the help articles). Read
// by the build as well as the app, so this module imports nothing.
//
//   ---
//   title: State graph
//   short: The graph with a node per state and an edge per throw ...
//   ---
//
//   The document itself.

const FRONT_MATTER = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/

export interface FrontMatter {
  /** Each key's value, trimmed. Values are plain strings: no YAML types or nesting. */
  fields: Map<string, string>
  /** Everything below the closing ---. */
  body: string
}

/**
 * Splits a file into its front matter and the rest, allowing only the
 * given keys, each once. Throws an error saying what is wrong; the caller
 * adds which file. A file without front matter is an error too.
 */
export function parseFrontMatter(source: string, keys: readonly string[]): FrontMatter {
  const match = FRONT_MATTER.exec(source.replace(/\r\n/g, '\n'))
  if (!match) throw new Error('must start with front matter between --- lines')
  const [, frontMatter, body] = match

  const fields = new Map<string, string>()
  for (const line of frontMatter.split('\n')) {
    if (line.trim() === '') continue
    const field = /^(\w+):\s*(.*)$/.exec(line)
    if (!field) throw new Error(`front matter line "${line}" is not "key: value"`)
    const [, key, value] = field
    if (!keys.includes(key)) throw new Error(`unknown key "${key}" (allowed: ${keys.join(', ')})`)
    if (fields.has(key)) throw new Error(`"${key}" is given twice`)
    fields.set(key, value.trim())
  }
  return { fields, body }
}

/**
 * Splits at the commas outside parentheses and brackets, so an entry
 * holding a sync or multiplex siteswap, `app:info?pattern=(4,2x)(2x,4)`,
 * stays whole.
 */
function splitTopLevel(text: string): string[] {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '(' || c === '[') depth++
    else if ((c === ')' || c === ']') && depth > 0) depth--
    else if (c === ',' && depth === 0) {
      parts.push(text.slice(start, i))
      start = i + 1
    }
  }
  return [...parts, text.slice(start)]
}

/**
 * A list value, `[one, two]`, as its trimmed entries; `[]` is no entries.
 * A comma inside parentheses or brackets belongs to its entry. Throws an
 * error naming the key for a value without brackets or with an empty
 * entry.
 */
export function parseList(key: string, value: string): string[] {
  const items = /^\[(.*)\]$/.exec(value)
  if (!items) throw new Error(`"${key}" must be a list in brackets: [one, two]`)
  if (items[1].trim() === '') return []
  const entries = splitTopLevel(items[1]).map((entry) => entry.trim())
  if (entries.some((entry) => entry === '')) throw new Error(`"${key}" has an empty entry`)
  return entries
}
