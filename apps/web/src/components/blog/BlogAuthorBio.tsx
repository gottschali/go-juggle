import { Anchor, Group, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import { findAuthor } from '../../lib/blog'
import type { BlogPostInfo } from '../../lib/blogPost'
import { renderInlineMarkdown } from '../../lib/markdown'
import { blogAuthorHref } from '../../lib/routes'
import { UserAvatar } from '../UserAvatar'

/**
 * The line each of a post's authors gives about themselves (`bio` in
 * authors.ts), with their picture and name, at the end of the post.
 * Nothing for authors without one.
 */
export function BlogAuthorBios({ post }: { post: BlogPostInfo }) {
  const authors = post.authors.flatMap((id) => {
    const author = findAuthor(id)
    return author?.bio ? [author] : []
  })
  if (authors.length === 0) return null
  return (
    <Stack gap="sm">
      {authors.map((author) => (
        <Group key={author.id} gap="sm" wrap="nowrap" align="center">
          <UserAvatar username={author.id} name={author.name} src={author.avatar} size="md" />
          <Stack gap={0}>
            <Anchor component={Link} to={blogAuthorHref(author.id)} fw={500} size="sm">
              {author.name}
            </Anchor>
            <BlogAuthorBio bio={author.bio!} />
          </Stack>
        </Group>
      ))}
    </Stack>
  )
}

/** An author's line about themselves: links and emphasis, as authors.ts writes it. */
export function BlogAuthorBio({ bio }: { bio: string }) {
  return (
    <Text
      size="sm"
      c="dimmed"
      // authors.ts is the app's own source, as a post's image credit is.
      dangerouslySetInnerHTML={{ __html: renderInlineMarkdown(bio) }}
    />
  )
}
