import { lazy } from 'react'

/*
 * The pages that are not mini apps, imported on demand so their code stays
 * out of the entry chunk: the admin tables and their charts, the Markdown
 * renderer and every bundled document, the profile, the not-found page. The
 * mini apps get the same treatment from the app registry (see
 * appRegistry.ts); the home page alone is eager, with only the landing
 * page's first screen.
 *
 * They live here rather than in main.tsx because that file has no exports,
 * which is a thing components may not do (react-refresh).
 */

export const ProfilePage = lazy(() => import('./ProfilePage'))
export const AdminPage = lazy(() => import('./AdminPage'))
export const StaticPage = lazy(() => import('./StaticPage'))
export const GlossaryTermPage = lazy(() => import('./GlossaryTermPage'))
export const BlogPostPage = lazy(() => import('./BlogPostPage'))
export const BlogAuthorPage = lazy(() => import('./BlogAuthorPage'))
export const NotFoundPage = lazy(() => import('./NotFoundPage'))

export const PublicProfilePage = lazy(() => import('./PublicProfilePage'))

export const ReceiveVideoPage = lazy(() => import('./ReceiveVideoPage'))
export const PairPage = lazy(() => import('./PairPage'))
export const OpenJifPage = lazy(() => import('./OpenJifPage'))
export const SharedAchievementPage = lazy(() => import('./SharedAchievementPage'))

type Load<T> = () => Promise<T>
const loaded = new Map<Load<unknown>, Promise<unknown>>()

/**
 * Runs an import once, and answers with the same promise from then on. main.tsx
 * waits for the page's code before the first render: given that very promise,
 * React renders the page at once, where a second `import()` would put the
 * loader in place of a prerendered page for a moment.
 */
export function loadOnce<T>(load: Load<T>): Promise<T> {
  if (!loaded.has(load)) loaded.set(load, load())
  return loaded.get(load) as Promise<T>
}

/** Pages of text alone, by path: prerendered whole (prerender.tsx). */
export const textPages = {
  '/help': () => import('./HelpPage'),
  '/blog': () => import('./BlogPage'),
}
export const HelpPage = lazy(() => loadOnce(textPages['/help']))
export const BlogPage = lazy(() => loadOnce(textPages['/blog']))

/** The landing page below its opening words, which HomePage shows. */
export const importLandingContent = () => import('../components/landing/LandingContent')
