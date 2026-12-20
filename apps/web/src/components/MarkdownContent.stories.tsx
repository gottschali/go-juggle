import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { MarkdownContent } from './MarkdownContent'

const meta = {
  component: MarkdownContent,
  tags: ['ai-generated'],
  args: {
    markdown: [
      '# Siteswap',
      '',
      'A **siteswap** writes a pattern as the heights of its throws: `531` throws a 5, a 3 and a 1.',
      '',
      '- [Siteswap Info](/apps/info?pattern=531) analyzes one',
      '- [The JIF format](/jif) describes a whole performance',
      '- [Juggling Lab](https://jugglinglab.org) animates them too',
    ].join('\n'),
  },
} satisfies Meta<typeof MarkdownContent>

export default meta
type Story = StoryObj<typeof meta>

/** The app's own documents: links within the app stay in it, links out open a new tab. */
export const Document: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: /Juggling Lab/ })).toHaveAttribute(
      'target',
      '_blank',
    )
    await expect(canvas.getByRole('link', { name: 'Siteswap Info' })).not.toHaveAttribute('target')
  },
}

/** An icon beside a heading helps readers scan for their platform. */
export const PlatformHeadings: Story = {
  args: { markdown: '## ![](icon:apple) iPhone and iPad\n\n## ![](icon:android) Android' },
  play: async ({ canvas }) => {
    for (const [name, anchor] of [
      ['iPhone and iPad', 'iphone-and-ipad'],
      ['Android', 'android'],
    ]) {
      const heading = canvas.getByRole('heading', { name, level: 2 })
      await expect(heading).toHaveAttribute('id', anchor)
      await expect(heading.querySelector('[aria-hidden="true"] > svg')).toBeVisible()
    }
  },
}
