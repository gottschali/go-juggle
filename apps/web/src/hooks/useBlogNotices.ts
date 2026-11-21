import { postsToNotify } from '../lib/blog'
import type { BlogPostInfo } from '../lib/blogPost'
import { useDismissedIds } from './useDismissedIds'

const DISMISSED_KEY = 'blog-notices-dismissed'
/** Dismissed slugs kept: a notice lasts two weeks, so the oldest can go. */
const MAX_DISMISSED = 50

/**
 * The new blog posts announced in the header's bell (a post's `notify`),
 * and dismissing one, which the post's page does too once it is read.
 * Signed in or not, a dismissal is kept in this browser: the posts are
 * bundled with the app, so the server knows nothing of them. Which posts
 * are due is worked out on every render, so a session left open past
 * midnight sees the notices of the new day.
 */
export function useBlogNotices(): {
  posts: BlogPostInfo[]
  dismiss: (slug: string) => void
} {
  const [dismissed, dismiss] = useDismissedIds(DISMISSED_KEY, MAX_DISMISSED)
  return {
    posts: postsToNotify().filter((post) => !dismissed.includes(post.slug)),
    dismiss,
  }
}
