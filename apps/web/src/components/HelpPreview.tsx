import { Group, Loader, Text } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import type { ReactElement } from 'react'
import { helpQueries, isHelpTopic } from '../lib/help'
import { HoverPreview } from './HoverPreview'

/**
 * Wraps a link to a help article, so that resting the mouse on it (or
 * tabbing to it) previews the article: its icon, title and summary. On a
 * touch screen there is no preview and a tap just follows the link. The
 * child must take a ref: an Anchor, an ActionIcon, a router Link.
 *
 * HelpLink is the question mark beside a heading, which has this built in;
 * a link in Markdown gets it on its own (MarkdownContent). For a glossary
 * word, use Term. An unknown topic, or the help index, previews nothing.
 */
export function HelpPreview({ topic, children }: { topic: string; children: ReactElement }) {
  if (!isHelpTopic(topic)) return children
  return (
    <HoverPreview
      inline
      w={300}
      withArrow
      styles={undefined}
      label={<HelpPreviewCard topic={topic} />}
    >
      {children}
    </HoverPreview>
  )
}

/** The article's summary. The previews are not in the first load: they are fetched here. */
function HelpPreviewCard({ topic }: { topic: string }) {
  const { data: article } = useQuery(helpQueries.preview(topic))
  if (!article) return <Loader size="xs" />
  return (
    <>
      <Group gap={6} wrap="nowrap" mb={2}>
        <article.icon size={18} aria-hidden />
        <Text size="sm" fw={600} inherit>
          {article.title}
        </Text>
      </Group>
      {article.summary}
    </>
  )
}
