import { Group, Loader, Text, Tooltip } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import type { ReactElement } from 'react'
import { helpQueries, isHelpTopic } from '../lib/help'

// As for a glossary word (Term): the mouse rests on the link a moment
// before the preview shows, so moving across a page doesn't flash them.
const OPEN_DELAY = 500

/**
 * Wraps a link to a help article, so that resting the mouse on it (or
 * tabbing to it) previews the article: its icon, title and summary. On a
 * touch screen there is no preview and a tap just follows the link. The
 * child must take a ref: an Anchor, an ActionIcon, a router Link.
 *
 * HelpLink is the question mark beside a heading, which has this built in;
 * a link in Markdown gets it on its own (MarkdownContent). For a glossary
 * word, use Term. An unknown topic, or the help index, previews nothing.
 *
 * The previews are not in the first load: they are fetched once a link
 * with one has rendered, long before a mouse can rest on it.
 */
export function HelpPreview({ topic, children }: { topic: string; children: ReactElement }) {
  const known = isHelpTopic(topic)
  const { data: article } = useQuery({ ...helpQueries.preview(topic), enabled: known })
  if (!known) return children
  return (
    <Tooltip
      openDelay={OPEN_DELAY}
      events={{ hover: true, focus: true, touch: false }}
      inline
      multiline
      w={300}
      position="top"
      withArrow
      label={
        article ? (
          <>
            <Group gap={6} wrap="nowrap" mb={2}>
              <article.icon size={18} aria-hidden />
              <Text size="sm" fw={600} inherit>
                {article.title}
              </Text>
            </Group>
            {article.summary}
          </>
        ) : (
          // Only while the previews' chunk is still loading: a disabled
          // Tooltip would miss a hover that came first.
          <Loader size="xs" />
        )
      }
    >
      {children}
    </Tooltip>
  )
}
