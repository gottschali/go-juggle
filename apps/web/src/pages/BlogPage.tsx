import { Chip, Container, Group, Stack, Text, TextInput, ThemeIcon, Title } from '@mantine/core'
import { useMemo } from 'react'
import { BlogPostCard } from '../components/blog/BlogPostCard'
import { BlogIcon, SearchIcon } from '../icons'
import { blogIndexPosts, matchesQuery, tagsOf } from '../lib/blog'
import { useUrlState } from '../lib/urlState'
import { useTranslation } from 'react-i18next'
import { entityName } from '../lib/entityName'

/**
 * The blog's index: every listed post, pinned first, then the newest,
 * found by a search of their titles, summaries and tags, or narrowed to
 * one tag (?tag=, which a post's tags link to); both are in the address.
 */
export default function BlogPage() {
  const { t } = useTranslation()
  const [tag, setTag] = useUrlState('blogTag')
  const [query, setQuery] = useUrlState('search')
  const listed = useMemo(() => blogIndexPosts(), [])
  const tags = useMemo(() => tagsOf(listed), [listed])
  const shown = listed.filter(
    (post) => (tag === '' || post.tags.includes(tag)) && matchesQuery(post, query.trim()),
  )

  // Choosing the chosen tag again shows every post.
  const chooseTag = (chosen: string) => void setTag(chosen === tag ? null : chosen)

  return (
    <Container size="md" py="md">
      <Stack gap="md">
        <Group gap="md" wrap="nowrap" align="center">
          <ThemeIcon size={56} radius="xl" variant="light" aria-hidden>
            <BlogIcon size={32} />
          </ThemeIcon>
          <Title order={1}>{t('shared.blog', 'Blog')}</Title>
        </Group>
        <Text c="dimmed">
          {t(
            'blog.explanationsTriviaAndNewsFromTheMakingOf',
            'Explanations, trivia and news from the making of Go Juggle.',
          )}
        </Text>
        {listed.length > 0 ? (
          <TextInput
            aria-label={t('blog.searchPosts', 'Search posts')}
            placeholder={t('blog.searchPosts', 'Search posts')}
            leftSection={<SearchIcon size={16} />}
            value={query}
            onChange={(event) => void setQuery(event.currentTarget.value)}
          />
        ) : null}
        {tags.length > 0 ? (
          <Group gap="xs" role="group" aria-label={t('shared.tags', 'Tags')}>
            {tags.map((name) => (
              <Chip key={name} size="sm" checked={name === tag} onChange={() => chooseTag(name)}>
                {name}
              </Chip>
            ))}
          </Group>
        ) : null}
        {shown.map((post) => (
          <BlogPostCard key={post.slug} post={post} />
        ))}
        {shown.length === 0 ? (
          <Text c="dimmed">
            {listed.length === 0
              ? t('shared.noEntitiesYet', 'No {{entity}} yet.', { entity: entityName('post', 0) })
              : t('blog.noEntitiesMatch', 'No {{entity}} match.', {
                  entity: entityName('post', 2),
                })}
          </Text>
        ) : null}
      </Stack>
    </Container>
  )
}
