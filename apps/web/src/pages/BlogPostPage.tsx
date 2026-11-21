import { Anchor, Breadcrumbs, Container, Loader, Stack, Text, Title } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { BlogByline, BlogPostBadges, BlogTags } from '../components/blog/BlogPostMeta'
import { MarkdownContent } from '../components/MarkdownContent'
import { blogQueries, findPost } from '../lib/blog'
import { renderMath } from '../lib/math'
import { blogHref } from '../lib/routes'
import NotFoundPage from './NotFoundPage'

/**
 * One blog post: its title, byline (with the day it was published, and
 * last updated), tags, then its text, with glossary words, help links and
 * math as in every document of the app's. Unlisted posts are here too,
 * for whoever has the link; a post before its day is not.
 */
export default function BlogPostPage() {
  const { slug = '' } = useParams<{ slug: string }>()
  const post = findPost(slug)
  const body = useQuery({ ...blogQueries.body(slug), enabled: Boolean(post) })

  if (!post) return <NotFoundPage />

  return (
    <Container size="sm" py="md">
      <Stack gap="sm" component="article">
        <Breadcrumbs>
          <Anchor component={Link} to={blogHref()} size="sm">
            Blog
          </Anchor>
        </Breadcrumbs>
        <BlogPostBadges post={post} />
        <Title order={1}>{post.title}</Title>
        <Text size="lg">{post.summary}</Text>
        <BlogByline post={post} withUpdated />
        <BlogTags tags={post.tags} />
        {body.isLoading ? <Loader /> : null}
        {body.data ? (
          <MarkdownContent markdown={body.data} math={renderMath} termIcons={post.termIcons} />
        ) : null}
      </Stack>
    </Container>
  )
}
