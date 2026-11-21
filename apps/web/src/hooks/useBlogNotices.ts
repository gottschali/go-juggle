import { useMemo, useState } from 'react'
import { postsToNotify } from '../lib/blog'
import type { BlogPostInfo } from '../lib/blogPost'

const DISMISSED_KEY = 'blog-notices-dismissed'
/** Dismissed slugs kept: a notice lasts two weeks, so the oldest can go. */
const MAX_DISMISSED = 50

const readDismissed = (): string[] => {
  try {
    const slugs: unknown = JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? '[]')
    return Array.isArray(slugs) ? slugs.filter((s): s is string => typeof s === 'string') : []
  } catch {
    return []
  }
}

/**
 * The new blog posts announced in the header's bell (a post's `notify`),
 * and dismissing one. Signed in or not, a dismissal is kept in this
 * browser: the posts are bundled with the app, so the server knows nothing
 * of them.
 */
export function useBlogNotices(): {
  posts: BlogPostInfo[]
  dismiss: (slug: string) => void
} {
  const [dismissed, setDismissed] = useState(readDismissed)
  const due = useMemo(() => postsToNotify(), [])

  const dismiss = (slug: string) => {
    const slugs = [...dismissed.filter((d) => d !== slug), slug].slice(-MAX_DISMISSED)
    setDismissed(slugs)
    try {
      localStorage.setItem(DISMISSED_KEY, JSON.stringify(slugs))
    } catch {
      // Storage unavailable: dismissed for this visit only.
    }
  }

  return { posts: due.filter((post) => !dismissed.includes(post.slug)), dismiss }
}
