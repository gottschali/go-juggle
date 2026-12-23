import {
  Anchor,
  AspectRatio,
  Container,
  Group,
  Image,
  Loader,
  Stack,
  Text,
  Title,
} from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { BlogAuthorBios } from '../components/blog/BlogAuthorBio'
import { BlogByline, BlogPostStatus, BlogTags } from '../components/blog/BlogPostMeta'
import { BlogRelated } from '../components/blog/BlogRelated'
import { MarkdownContent } from '../components/MarkdownContent'
import { ShareButton } from '../components/ShareButton'
import { useBlogNotices } from '../hooks/useBlogNotices'
import { blogQueries, findPost } from '../lib/blog'
import { renderInlineMarkdown } from '../lib/markdown'
import { renderMath } from '../lib/math'
import { blogHref } from '../lib/routes'
import NotFoundPage from './NotFoundPage'
import { useTranslation } from 'react-i18next'

/**
 * One blog post: its cover image, if it has one, with its credit, its title, byline (with the day it was published, and
 * last updated), a line with the way back to the blog, its badges and
 * tags, then its text, with glossary words, help links and
 * math as in every document of the app's, what its authors say about
 * themselves (if they do), a footer asking the reader
 * to share it, and the pages it names to read next. Opening it dismisses
 * its notice in the header's bell. Unlisted posts are here too,
 * for whoever has the link; a post before its day is not.
 */
/** The post's title, summary and address, without whatever the URL had after it. */
function shareContent(post: { title: string; summary: string }) {
  const url = new URL(window.location.href)
  url.search = ''
  url.hash = ''
  return { title: post.title, text: post.summary, url: url.toString() }
}

export default function BlogPostPage() {
  const { t } = useTranslation()
  const { slug = '' } = useParams<{ slug: string }>()
  const post = findPost(slug)
  const body = useQuery({ ...blogQueries.body(slug), enabled: Boolean(post) })
  // Read, however the reader got here: its notice in the bell, if it is
  // showing, has done its job.
  const notices = useBlogNotices()
  const showing = notices.posts.some((notified) => notified.slug === slug)
  const { dismiss } = notices
  useEffect(() => {
    if (showing) dismiss(slug)
  }, [showing, slug, dismiss])

  if (!post) return <NotFoundPage />

  return (
    <Container size="sm" py="md">
      <Stack gap="sm" component="article">
        {post.image ? (
          <Stack gap={4} component="figure" m={0}>
            <AspectRatio ratio={2}>
              <Image src={post.image} alt={post.imageAlt} radius="md" fit="cover" />
            </AspectRatio>
            {post.imageCredit ? (
              <Text
                component="figcaption"
                size="xs"
                c="dimmed"
                // The credit is the post's own front matter, checked by the build.
                dangerouslySetInnerHTML={{ __html: renderInlineMarkdown(post.imageCredit) }}
              />
            ) : null}
          </Stack>
        ) : null}
        <Title order={1}>{post.title}</Title>
        <Text size="lg">{post.summary}</Text>
        <BlogByline post={post} withUpdated />
        <Group gap="sm" align="center">
          <Anchor component={Link} to={blogHref()} size="sm">
            {t('common.blog')}
          </Anchor>
          <BlogPostStatus post={post} />
          <BlogTags tags={post.tags} />
        </Group>
        {body.isLoading ? <Loader /> : null}
        {body.data ? (
          <MarkdownContent
            markdown={body.data.markdown}
            images={body.data.images}
            math={renderMath}
            termIcons={post.termIcons}
          />
        ) : null}
        {body.data ? <BlogAuthorBios post={post} /> : null}
        {body.data ? (
          <Group
            component="footer"
            justify="space-between"
            gap="sm"
            mt="lg"
            pt="md"
            style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}
          >
            <Text fw={500}>{t('blog.enjoyedReadingSpread')}</Text>
            <ShareButton label={t('common.share')} size={16} content={() => shareContent(post)} />
          </Group>
        ) : null}
        <BlogRelated related={post.related} />
      </Stack>
    </Container>
  )
}
