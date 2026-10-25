import { Group, Text, Tooltip } from '@mantine/core'
import type { ReactElement } from 'react'
import { helpArticle } from '../lib/help'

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
 */
export function HelpPreview({ topic, children }: { topic: string; children: ReactElement }) {
  const article = topic === 'index' ? undefined : helpArticle(topic)
  if (!article) return children
  const { icon: ArticleIcon, title, summary } = article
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
        <>
          <Group gap={6} wrap="nowrap" mb={2}>
            <ArticleIcon size={18} aria-hidden />
            <Text size="sm" fw={600} inherit>
              {title}
            </Text>
          </Group>
          {summary}
        </>
      }
    >
      {children}
    </Tooltip>
  )
}
