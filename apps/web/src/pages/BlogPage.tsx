import { Chip, Container, Group, Stack, Text, TextInput, ThemeIcon, Title } from '@mantine/core'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { BlogPostCard } from '../components/blog/BlogPostCard'
import { BlogIcon, SearchIcon } from '../icons'
import { blogIndexPosts, matchesQuery, tagsOf } from '../lib/blog'

/**
 * The blog's index: every listed post, pinned first, then the newest,
 * found by a search of their titles, summaries and tags, or narrowed to
 * one tag (?tag=, which a post's tags link to).
 */
export default function BlogPage() {
  const [params, setParams] = useSearchParams()
  const tag = params.get('tag')
  const [query, setQuery] = useState('')
  const listed = useMemo(() => blogIndexPosts(), [])
  const tags = useMemo(() => tagsOf(listed), [listed])
  const shown = listed.filter(
    (post) => (tag === null || post.tags.includes(tag)) && matchesQuery(post, query.trim()),
  )

  // Choosing the chosen tag again shows every post.
  const chooseTag = (chosen: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (chosen === tag) next.delete('tag')
        else next.set('tag', chosen)
        return next
      },
      { replace: true },
    )

  return (
    <Container size="md" py="md">
      <Stack gap="md">
        <Group gap="md" wrap="nowrap" align="center">
          <ThemeIcon size={56} radius="xl" variant="light" aria-hidden>
            <BlogIcon size={32} />
          </ThemeIcon>
          <Title order={1}>Blog</Title>
        </Group>
        <Text c="dimmed">Explanations, trivia and news from the making of Go Juggle.</Text>
        {listed.length > 0 ? (
          <TextInput
            aria-label="Search posts"
            placeholder="Search posts"
            leftSection={<SearchIcon size={16} />}
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
          />
        ) : null}
        {tags.length > 0 ? (
          <Group gap="xs" role="group" aria-label="Tags">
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
          <Text c="dimmed">{listed.length === 0 ? 'No posts yet.' : 'No post matches.'}</Text>
        ) : null}
      </Stack>
    </Container>
  )
}
