import { appAt, appHref } from '../appRegistry'
import { findPost } from './blog'
import { glossaryTerm } from './glossary'
import { helpArticle } from './helpArticles'
import { staticPages } from './routes'

/** The pages besides the static ones and the apps that a post may point to by path. */
const otherPages: Record<string, string> = { '/jif': 'JIF', '/blog': 'Blog' }

/**
 * Where a post's related link (its `related`) leads and what it is called:
 * a post's or help article's title, a term's, a page's or an app's name.
 * The path itself for a page none of those know.
 */
export function relatedLink(link: string): { to: string; label: string } {
  const to = appHref(link) ?? link
  const path = to.replace(/[?#].*$/, '')
  const slug = /^\/blog\/([a-z0-9-]+)$/.exec(path)?.[1]
  const term = /^\/help\/glossary\/([a-z0-9-]+)$/.exec(path)?.[1]
  const topic = /^\/help\/([a-z0-9-]+)$/.exec(path)?.[1]
  const label =
    (slug && findPost(slug)?.title) ||
    (term && glossaryTerm(term)?.title) ||
    (topic && helpArticle(topic)?.title) ||
    staticPages.find((page) => page.to === path)?.label ||
    otherPages[path] ||
    appAt(to)?.label ||
    to
  return { to, label }
}
