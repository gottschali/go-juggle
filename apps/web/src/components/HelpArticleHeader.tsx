import { Group, ThemeIcon, Title } from '@mantine/core'
import { helpArticle } from '../lib/helpArticles'

/**
 * A help article's heading: the icon the app uses for its concept, large,
 * beside the article's title. The article's Markdown then starts below
 * its # line, which this replaces (lib/helpArticle).
 */
export function HelpArticleHeader({ topic }: { topic: string }) {
  const article = helpArticle(topic)
  if (!article) return null
  const { icon: ArticleIcon, title } = article
  return (
    <Group gap="md" wrap="nowrap" align="center">
      <ThemeIcon size={56} radius="xl" variant="light" aria-hidden>
        <ArticleIcon size={32} />
      </ThemeIcon>
      <Title order={1}>{title}</Title>
    </Group>
  )
}
