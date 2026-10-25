import { queryOptions } from '@tanstack/react-query'
import { parseGlossaryEntry, type GlossaryEntry } from './glossaryEntry'

// The glossary's articles, each its own chunk, loaded by the term's page.
// Apart from lib/glossary, whose short index is in every page's bundle.
const articles = import.meta.glob<string>('../content/glossary/*.md', {
  query: '?raw',
  import: 'default',
})

/** A term with its article, or null for an id that is no term. */
export async function loadGlossaryEntry(id: string): Promise<GlossaryEntry | null> {
  const load = articles[`../content/glossary/${id}.md`]
  return load ? parseGlossaryEntry(id, await load()) : null
}

export const glossaryQueries = {
  all: () => ['glossary'] as const,
  /** Bundled with the app, so never stale. */
  entry: (id: string) =>
    queryOptions({
      queryKey: [...glossaryQueries.all(), 'entry', id],
      queryFn: () => loadGlossaryEntry(id),
      staleTime: Infinity,
    }),
}
