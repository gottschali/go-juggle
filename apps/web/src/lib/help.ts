import articles from 'virtual:help-articles'
import type { Icon } from '../icons'
import type { HelpArticleInfo } from './helpArticle'

/*
 * What a link to a help article previews: each article's title, icon and
 * one-paragraph summary. The articles are Markdown files under
 * src/content/help (lib/helpArticle says their format); the build reads
 * and checks them (vite.config.ts), so only this index is in the bundle up
 * front and the articles load with the help page.
 */

export type HelpArticlePreview = Omit<HelpArticleInfo, 'icon'> & { icon: Icon }

const byTopic = new Map(articles.map((article) => [article.topic, article]))

/** The article on a topic ("index" for the help index), if there is one. */
export const helpArticle = (topic: string): HelpArticlePreview | undefined => byTopic.get(topic)

/**
 * The topic of an in-app link to a help article (/help/goals,
 * /help/plans#the-bar), or undefined for any other link, the help index's
 * included.
 */
export function helpTopicOf(href: string): string | undefined {
  const topic = /^\/help\/([a-z0-9-]+)\/?(?:#.*)?$/.exec(href)?.[1]
  return topic && topic !== 'index' && byTopic.has(topic) ? topic : undefined
}
