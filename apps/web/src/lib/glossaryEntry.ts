// The glossary's file format, read both by the app and by the build (the
// `glossary` plugin in vite.config.ts), which fails on a malformed entry.
// So this module imports nothing of the app's.
//
// A term is a Markdown file under src/content/glossary, named after its id:
//
//   ---
//   title: State graph
//   aliases: [state graphs, state diagram]
//   short: The graph with a node per state and an edge per throw ...
//   ---
//
//   Anything below the front matter is the term's longer article.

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
}

/** A term with its article, Markdown that may hold $math$. */
export interface GlossaryEntry extends GlossaryTerm {
  body: string
}

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/
const FRONT_MATTER = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/
const KEYS = ['title', 'aliases', 'short']

/**
 * Reads one term's file, throwing an error that names the file and what
 * is wrong with it.
 */
export function parseGlossaryEntry(id: string, source: string): GlossaryEntry {
  const fail = (message: string): never => {
    throw new Error(`glossary/${id}.md: ${message}`)
  }
  if (!ID.test(id)) fail('the file name must be lower-case words joined by hyphens')
  const match = FRONT_MATTER.exec(source.replace(/\r\n/g, '\n'))
  if (!match) fail('must start with front matter between --- lines')
  const [, frontMatter, body] = match!

  const fields = new Map<string, string>()
  for (const line of frontMatter.split('\n')) {
    if (line.trim() === '') continue
    const field = /^(\w+):\s*(.*)$/.exec(line)
    if (!field) fail(`front matter line "${line}" is not "key: value"`)
    const [, key, value] = field!
    if (!KEYS.includes(key)) fail(`unknown key "${key}" (allowed: ${KEYS.join(', ')})`)
    if (fields.has(key)) fail(`"${key}" is given twice`)
    fields.set(key, value.trim())
  }

  const title = fields.get('title') ?? fail('"title" is missing')
  const short = fields.get('short') ?? fail('"short" is missing')
  if (title === '') fail('"title" is empty')
  if (short === '') fail('"short" is empty')
  // The tooltip shows it as plain text: no math, code, HTML, emphasis or links.
  if (/[$`<>]|\*\*|\]\(/.test(short)) fail('"short" is plain text: no Markdown, HTML or math')

  let aliases: string[] = []
  const list = fields.get('aliases')
  if (list !== undefined) {
    const items = /^\[(.*)\]$/.exec(list)
    if (!items) fail('"aliases" must be a list in brackets: [one, two]')
    aliases = items![1].split(',').map((alias) => alias.trim())
    if (aliases.some((alias) => alias === '')) fail('"aliases" has an empty entry')
  }

  return { id, title, aliases, short, hasMore: body.trim() !== '', body: body.trim() }
}

/** The words a term is found by: its title and its aliases. */
export const termWords = (term: GlossaryTerm) => [term.title, ...term.aliases]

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
