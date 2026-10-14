// Where each kind of resource's page lives. Every link to a trick, list,
// project, or practice session goes through these, so the URL scheme is
// decided in one place.

export const trickHref = (id: string) => `/apps/tricks/${id}`
export const listHref = (id: string) => `/apps/lists/${id}`
export const projectHref = (id: string) => `/apps/projects/${id}`
export const sessionHref = (id: string) => `/apps/practice-log/sessions/${id}`
/** A plan: a session that has not started, so it lives beside the sessions it becomes. */
export const planHref = (id: string) => `/apps/practice-log/plans/${id}`
export const templateHref = (id: string) => `/apps/practice-log/templates/${id}`

/** The static pages, linked from the sidebar's footer and the settings. */
export const staticPages = [
  { to: '/about', label: 'About' },
  { to: '/privacy', label: 'Privacy' },
  { to: '/changelog', label: 'Changelog' },
]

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
  const project = params.get('project')
  if (project) return projectHref(project)
  const session = params.get('session')
  if (session) return sessionHref(session)
  return null
}
