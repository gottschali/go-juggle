import { appAt, appHref } from '../appRegistry'
import { findAuthor, findPost } from './blog'
import { glossaryTerm } from './glossary'
import { helpArticle } from './helpArticles'
import { pageLabel } from './routes'

/**
 * Where a post's related link (its `related`) leads and what it is called:
 * a post's or help article's title, an author's or term's name, a page's
 * or an app's. The path itself for a page none of those know. Undefined
 * for a post this build or day does not have: one published later, which
 * the build left out or the reader cannot see yet, is left out of the list
 * until it is.
 */
export function relatedLink(link: string): { to: string; label: string } | undefined {
  const to = appHref(link) ?? link
  const path = to.replace(/[?#].*$/, '')
  const slug = /^\/blog\/([a-z0-9-]+)$/.exec(path)?.[1]
  if (slug !== undefined && slug !== 'authors') {
    const post = findPost(slug)
    return post ? { to, label: post.title } : undefined
  }
  const author = /^\/blog\/authors\/([^/]+)$/.exec(path)?.[1]
  const term = /^\/help\/glossary\/([a-z0-9-]+)$/.exec(path)?.[1]
  const topic = /^\/help\/([a-z0-9-]+)$/.exec(path)?.[1]
  const label =
    (author && findAuthor(author)?.name) ||
    (term && glossaryTerm(term)?.title) ||
    (topic && helpArticle(topic)?.title) ||
    pageLabel(path) ||
    appAt(path)?.label ||
    to
  return { to, label }
}
