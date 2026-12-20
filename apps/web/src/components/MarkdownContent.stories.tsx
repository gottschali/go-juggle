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

/** Icons beside headings help readers scan for their platform and browser. */
export const PlatformHeadings: Story = {
  args: {
    markdown: [
      '## ![](icon:apple) iPhone and iPad',
      '### ![](icon:safari) Safari',
      '### ![](icon:firefox) Firefox for iOS',
      '## ![](icon:android) Android',
      '### ![](icon:chrome) Chrome',
      '### ![](icon:firefox) Firefox',
    ].join('\n\n'),
  },
  play: async ({ canvas }) => {
    for (const [name, anchor] of [
      ['iPhone and iPad', 'iphone-and-ipad'],
      ['Safari', 'safari'],
      ['Firefox for iOS', 'firefox-for-ios'],
      ['Android', 'android'],
      ['Chrome', 'chrome'],
      ['Firefox', 'firefox'],
    ]) {
      const heading = canvas.getByRole('heading', { name: new RegExp(`^${name}$`) })
      await expect(heading).toHaveAttribute('id', anchor)
      await expect(heading.querySelector('[aria-hidden="true"] > svg')).toBeVisible()
    }
  },
}
