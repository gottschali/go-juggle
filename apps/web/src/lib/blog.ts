import { queryOptions } from '@tanstack/react-query'
import { posts, sources } from 'virtual:blog'
import { blogAuthors } from '../content/blog/authors'
import type { BlogPostInfo } from './blogPost'

/*
 * The blog, as the pages see it: which posts are listed, in what order,
 * and each one's text. The posts' front matter is bundled with the app
 * (the `blog` plugin in vite.config.ts); a post's text is a chunk of its
 * own, loaded by its page.
 */

/** Today, as YYYY-MM-DD in the reader's time zone, which `published` is compared with. */
export const today = () => new Date().toLocaleDateString('sv')

/** A draft: private, so only the dev server has it. */
export const isDraft = (post: BlogPostInfo) => post.visibility === 'private'

/**
 * Published on a day still to come. A build leaves such posts out (the
 * `blog` plugin); one built on its day is still hidden from a reader whose
 * day it is not yet. The dev server shows them.
 */
export const isScheduled = (post: BlogPostInfo, day = today()) => post.published > day

/** Whether the post can be read yet. The dev server shows every post it has. */
export const isOut = (post: BlogPostInfo, day = today()) =>
  import.meta.env.DEV || (post.visibility !== 'private' && !isScheduled(post, day))

/** Pinned first, then the newest. */
export function byPinnedThenNewest(a: BlogPostInfo, b: BlogPostInfo): number {
  if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
  if (a.published !== b.published) return a.published < b.published ? 1 : -1
  return a.slug.localeCompare(b.slug)
}

/**
 * The posts the index, the home page and an author's page list, in order:
 * the ones out, unlisted ones aside.
 */
export function listedPosts(
  all: BlogPostInfo[] = posts,
  day = today(),
  previewUnlisted = false,
): BlogPostInfo[] {
  const includeUnlisted = previewUnlisted && import.meta.env.DEV
  return all
    .filter((post) => (includeUnlisted || post.visibility !== 'unlisted') && isOut(post, day))
    .sort(byPinnedThenNewest)
}

/** The blog index also previews unlisted posts on the dev server. */
export const blogIndexPosts = () => listedPosts(posts, today(), true)

/** How many days a post with `notify` stays in the header's bell. */
export const NOTIFY_DAYS = 14

/** The day `days` after a YYYY-MM-DD day, as YYYY-MM-DD. */
const addDays = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)

/**
 * The posts to announce in the header's bell: listed, with a `notify`, in
 * their first NOTIFY_DAYS days. Newest first. Not before their day, even
 * on the dev server, which lists them early.
 */
export function postsToNotify(all: BlogPostInfo[] = posts, day = today()): BlogPostInfo[] {
  return listedPosts(all, day)
    .filter(
      (post) =>
        post.notify && !isScheduled(post, day) && day < addDays(post.published, NOTIFY_DAYS),
    )
    .sort((a, b) => (a.published < b.published ? 1 : a.published > b.published ? -1 : 0))
}

/** The post at /blog/<slug>, unlisted ones included, or undefined. */
export function findPost(slug: string, day = today()): BlogPostInfo | undefined {
  const post = posts.find((candidate) => candidate.slug === slug)
  return post && isOut(post, day) ? post : undefined
}

export const findAuthor = (id: string) => blogAuthors.find((author) => author.id === id)

/** Published public posts credited to the account, including co-authored posts. */
export function publishedPostsByProfile(
  username: string,
  all: BlogPostInfo[] = posts,
  day = today(),
): BlogPostInfo[] {
  const profile = username.toLowerCase()
  const ids = blogAuthors
    .filter((author) => author.profileUsername?.toLowerCase() === profile)
    .map(({ id }) => id)
  return all
    .filter(
      (post) =>
        post.visibility === 'public' &&
        !isScheduled(post, day) &&
        post.authors.some((id) => ids.includes(id)),
    )
    .sort(byPinnedThenNewest)
}

/** The tags the listed posts carry, the most used first. */
export function tagsOf(listed: BlogPostInfo[]): string[] {
  const counts = new Map<string, number>()
  for (const post of listed)
    for (const tag of post.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([tag]) => tag)
}

/** Whether every word of the query is in the post's title, summary or tags. */
export function matchesQuery(post: BlogPostInfo, query: string): boolean {
  const text = [post.title, post.summary, ...post.tags].join(' ').toLowerCase()
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word))
}

const dayFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

/** A YYYY-MM-DD day for reading: "21 Nov 2026", in the reader's locale. */
export const formatDay = (day: string) => dayFormat.format(new Date(`${day}T00:00:00Z`))

export const blogQueries = {
  all: () => ['blog'] as const,
  /**
   * A post's Markdown below its front matter, with its images' URLs, or
   * null. Bundled with the app, so never stale.
   */
  body: (slug: string) =>
    queryOptions({
      queryKey: [...blogQueries.all(), 'body', slug],
      queryFn: async () => (await sources[slug]?.()) ?? null,
      staleTime: Infinity,
    }),
}
