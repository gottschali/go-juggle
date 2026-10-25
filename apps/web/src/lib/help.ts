import { queryOptions } from '@tanstack/react-query'
import topics from 'virtual:help-topics'

/*
 * Which links lead to a help article, and their previews. Only the topics
 * are in the first load; the titles, icons and summaries (lib/helpArticles)
 * are a chunk of their own, loaded once a preview is wanted.
 */

const known = new Set(topics)

/** Whether there is an article on the topic, the help index aside. */
export const isHelpTopic = (topic: string) => topic !== 'index' && known.has(topic)

/**
 * The topic of an in-app link to a help article (/help/goals,
 * /help/plans#the-bar), or undefined for any other link, the help index's
 * included.
 */
export function helpTopicOf(href: string): string | undefined {
  const topic = /^\/help\/([a-z0-9-]+)\/?(?:#.*)?$/.exec(href)?.[1]
  return topic && isHelpTopic(topic) ? topic : undefined
}

export const helpQueries = {
  all: () => ['help'] as const,
  /** An article's title, icon and summary, or null. Bundled with the app, so never stale. */
  preview: (topic: string) =>
    queryOptions({
      queryKey: [...helpQueries.all(), 'preview', topic],
      queryFn: async () => (await import('./helpArticles')).helpArticle(topic) ?? null,
      staleTime: Infinity,
    }),
}
