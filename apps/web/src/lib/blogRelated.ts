import { appAt, appHref } from '../appRegistry'
import { findPost } from './blog'
import { glossaryTerm } from './glossary'
import { helpArticle } from './helpArticles'
import { staticPages } from './routes'

/** The pages besides the static ones and the apps that a post may point to by path. */
const otherPages: Record<string, string> = { '/jif': 'JIF' }

/**
 * Where a post's related link (its `related`) leads and what it is called:
 * a post's or help article's title, a term's, a page's or an app's name.
 * The path itself for a page none of those know. Undefined for a post this
 * build or day does not have: one published later, which the build left
 * out or the reader cannot see yet, is left out of the list until it is.
 */
export function relatedLink(link: string): { to: string; label: string } | undefined {
  const to = appHref(link) ?? link
  const path = to.replace(/[?#].*$/, '')
  const slug = /^\/blog\/([a-z0-9-]+)$/.exec(path)?.[1]
  if (slug !== undefined) {
    const post = findPost(slug)
    return post ? { to, label: post.title } : undefined
  }
  const term = /^\/help\/glossary\/([a-z0-9-]+)$/.exec(path)?.[1]
  const topic = /^\/help\/([a-z0-9-]+)$/.exec(path)?.[1]
  const label =
    (term && glossaryTerm(term)?.title) ||
    (topic && helpArticle(topic)?.title) ||
    staticPages.find((page) => page.to === path)?.label ||
    otherPages[path] ||
    appAt(to)?.label ||
    to
  return { to, label }
}
