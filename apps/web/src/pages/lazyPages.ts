import { lazy } from 'react'

/*
 * The pages that are not mini apps, imported on demand so their code stays
 * out of the entry chunk: the admin tables and their charts, the Markdown
 * renderer and every bundled document, the profile, the not-found page. The
 * mini apps get the same treatment from the app registry (see
 * appRegistry.ts); the home page is the landing page, so it alone stays
 * eager.
 *
 * They live here rather than in main.tsx because that file has no exports,
 * which is a thing components may not do (react-refresh).
 */

export const ProfilePage = lazy(() => import('./ProfilePage'))
export const AdminPage = lazy(() => import('./AdminPage'))
export const StaticPage = lazy(() => import('./StaticPage'))
export const HelpPage = lazy(() => import('./HelpPage'))
export const GlossaryTermPage = lazy(() => import('./GlossaryTermPage'))
export const BlogPage = lazy(() => import('./BlogPage'))
export const BlogPostPage = lazy(() => import('./BlogPostPage'))
export const BlogAuthorPage = lazy(() => import('./BlogAuthorPage'))
export const NotFoundPage = lazy(() => import('./NotFoundPage'))

export const PublicProfilePage = lazy(() => import('./PublicProfilePage'))

export const ReceiveVideoPage = lazy(() => import('./ReceiveVideoPage'))
export const OpenJifPage = lazy(() => import('./OpenJifPage'))
export const SharedAchievementPage = lazy(() => import('./SharedAchievementPage'))
