import i18next from 'i18next'
import type { PropKind } from './props'
// Where each kind of resource's page lives. Every link to a trick, list,
// or practice session goes through these, so the URL scheme is decided in
// one place.

/**
 * A trick's page. `listId` is the list a trick shared through one is read
 * by; `prop` the prop to show a trick done with anything with, that of the
 * list it is opened from.
 */
export const trickHref = (id: string, listId?: string, prop?: PropKind | null) => {
  const query = new URLSearchParams({
    ...(listId && { fromList: listId }),
    ...(prop && { prop }),
  }).toString()
  return `/apps/tricks/${id}${query && `?${query}`}`
}
/** The trick library, filtered to the tricks carrying one tag when tagId is given. */
export const libraryHref = (tagId?: string) =>
  tagId ? `/apps/tricks?tag=${encodeURIComponent(tagId)}` : '/apps/tricks'
export const listHref = (id: string) => `/apps/lists/${id}`
export const achievementHref = (token: string) => `/achievements/${encodeURIComponent(token)}`
export const publicProfileHref = (username: string) => `/u/${encodeURIComponent(username)}`
export const sessionHref = (id: string) => `/apps/practice-log/sessions/${id}`
/** A plan: a session that has not started, so it lives beside the sessions it becomes. */
export const planHref = (id: string) => `/apps/practice-log/plans/${id}`
export const templateHref = (id: string) => `/apps/practice-log/templates/${id}`
/** Where a watch is connected; it opens this itself, with its code in the address. */
export const pairHref = '/pair'
/** A siteswap's Siteswap Info page. */
export const siteswapInfoHref = (pattern: string) =>
  `/apps/info?pattern=${encodeURIComponent(pattern)}`

/**
 * A help article, or the help index without a topic. The topics are the
 * files under src/content/help (see pages/HelpPage); a section is one of
 * its headings' anchors (lib/markdown's headingId).
 */
export const helpHref = (topic?: string, section?: string) =>
  `${topic ? `/help/${topic}` : '/help'}${section ? `#${section}` : ''}`

/** A glossary term's page (lib/glossary), filed under the help. */
export const glossaryHref = (id: string) => `/help/glossary/${id}`

/** The Lexicon: every glossary term on a card. */
export const lexiconHref = '/apps/lexicon'

/** The blog's index, filtered to one tag's posts when tag is given. */
export const blogHref = (tag?: string) => (tag ? `/blog?tag=${encodeURIComponent(tag)}` : '/blog')
/** One blog post (src/content/blog/<slug>.md). */
export const blogPostHref = (slug: string) => `/blog/${slug}`
/** A byline destination that opens the author’s public profile when available. */
export const blogAuthorHref = (id: string) => `/blog/authors/${id}`

/** The static pages, linked from the sidebar's footer and the settings. */
const staticPage = (to: string, key: 'help' | 'blog' | 'about' | 'privacy' | 'changelog') => ({
  to,
  get label() {
    return i18next.t(`nav.pages.${key}`)
  },
})

export const staticPages = [
  staticPage('/help', 'help'),
  staticPage('/blog', 'blog'),
  staticPage('/about', 'about'),
  staticPage('/privacy', 'privacy'),
  staticPage('/changelog', 'changelog'),
]

/** The pages that are neither apps nor help: the static ones, and the JIF format's page. */
export const documentPages = [
  ...staticPages,
  {
    to: '/jif',
    get label() {
      return i18next.t('app.jIF')
    },
  },
]

/** The name of one of documentPages, by its path. */
export const pageLabel = (path: string): string | undefined =>
  documentPages.find((page) => page.to === path)?.label

/**
 * The page a pre-path-scheme URL (`?trick=<id>`, `?list=<id>`, ...) now
 * lives at, so old bookmarks and shared links keep working; null when
 * search holds none of them.
 */
export function legacyResourceHref(search: string): string | null {
  const params = new URLSearchParams(search)
  const trick = params.get('trick')
  if (trick) return trickHref(trick)
  const list = params.get('list')
  if (list) return listHref(list)
  // Projects became lists (#?), keeping their ids.
  const project = params.get('project')
  if (project) return listHref(project)
  const session = params.get('session')
  if (session) return sessionHref(session)
  return null
}
