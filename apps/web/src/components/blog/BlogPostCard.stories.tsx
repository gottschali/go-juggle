import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { BlogPostCard } from './BlogPostCard'

const meta = {
  component: BlogPostCard,
  tags: ['ai-generated'],
  args: {
    post: {
      slug: 'why-441',
      title: 'Why 441 is harder than it looks',
      summary: 'Three balls, and still a pattern most jugglers take weeks to learn.',
      published: '2026-11-21',
      authors: ['gottschali'],
      tags: ['theory', 'async'],
      pinned: false,
      termIcons: false,
      visibility: 'public',
      related: [],
      readingMinutes: 4,
    },
  },
} satisfies Meta<typeof BlogPostCard>

export default meta
type Story = StoryObj<typeof meta>

/** A post in the blog's index or on the home page: the title links to it, each tag to its posts. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: meta.args.post.title })).toHaveAttribute(
      'href',
      '/blog/why-441',
    )
    await expect(canvas.getByRole('link', { name: 'theory' })).toHaveAttribute(
      'href',
      '/blog?tag=theory',
    )
  },
}

/** A post written together: every author named in the byline, each linking to their page. */
export const SeveralAuthors: Story = {
  args: { post: { ...meta.args.post, authors: ['gottschali', 'storybook', 'someone'] } },
  play: async ({ canvas }) => {
    for (const username of ['gottschali', 'storybook', 'someone'])
      await expect(canvas.getByRole('link', { name: username })).toHaveAttribute(
        'href',
        `/blog/authors/${username}`,
      )
  },
}

/** A post with a cover image: a small thumbnail beside the text, decorative here. */
export const WithCover: Story = {
  args: {
    post: {
      ...meta.args.post,
      image: '/mountains/brisi.jpg',
      imageAlt: 'The Brisi above the Walensee',
    },
  },
}

/** A pinned post, listed before the others. */
export const Pinned: Story = { args: { post: { ...meta.args.post, pinned: true } } }

/** A private post on the dev server: marked so it never passes for one readers can see. */
export const Draft: Story = { args: { post: { ...meta.args.post, visibility: 'private' } } }
