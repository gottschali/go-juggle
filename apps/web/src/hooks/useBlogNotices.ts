import { postsToNotify } from '../lib/blog'
import type { BlogPostInfo } from '../lib/blogPost'
import { useDismissedIds } from './useDismissedIds'

const DISMISSED_KEY = 'blog-notices-dismissed'

/**
 * The new blog posts announced in the header's bell (a post's `notify`),
 * and dismissing one, which the post's page does too once it is read.
 * Signed in or not, a dismissal is kept in this browser: the posts are
 * bundled with the app, so the server knows nothing of them. Which posts
 * are due is worked out again on every render (a route change, say), not
 * on a timer: a page left open past midnight shows the new day's notices
 * once it next renders.
 */
export function useBlogNotices(): {
  posts: BlogPostInfo[]
  dismiss: (slug: string) => void
} {
  const [dismissed, dismiss] = useDismissedIds(DISMISSED_KEY)
  return {
    posts: postsToNotify().filter((post) => !dismissed.includes(post.slug)),
    dismiss,
  }
}
