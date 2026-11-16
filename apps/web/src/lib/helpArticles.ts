import articles from 'virtual:help-articles'
import type { Icon } from '../icons'
import type { HelpArticleInfo } from './helpArticle'

/*
 * Each help article's title, icon and one-paragraph summary, for its
 * header and for the previews of links to it. The articles are Markdown
 * files under src/content/help (lib/helpArticle says their format); the
 * build reads and checks them (vite.config.ts). Not in the first load:
 * the help page imports this, and a link's preview loads it through
 * helpQueries (lib/help).
 */

export type HelpArticlePreview = Omit<HelpArticleInfo, 'icon'> & { icon: Icon }

const byTopic = new Map(articles.map((article) => [article.topic, article]))

/** Every article but the help index, in topic order: what the search looks through. */
export const helpArticleList: HelpArticlePreview[] = articles.filter((a) => a.topic !== 'index')

/** The article on a topic ("index" for the help index), if there is one. */
export const helpArticle = (topic: string): HelpArticlePreview | undefined => byTopic.get(topic)
