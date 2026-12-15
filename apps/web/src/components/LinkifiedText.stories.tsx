import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { LinkifiedText } from './LinkifiedText'

const meta = {
  component: LinkifiedText,
  tags: ['ai-generated'],
  args: {
    size: 'sm',
    children:
      'Club passing patterns for two jugglers. Names compiled by Christian Kästner for Compatible Siteswaps: https://github.com/ckaestne/CompatSiteswaps.',
  },
} satisfies Meta<typeof LinkifiedText>

export default meta
type Story = StoryObj<typeof meta>

/**
 * A list's description crediting its source: the address is a link, and the
 * full stop after it stays text.
 */
export const WithAddress: Story = {
  play: async ({ canvas }) => {
    const link = canvas.getByRole('link', { name: 'https://github.com/ckaestne/CompatSiteswaps' })
    await expect(link).toHaveAttribute('href', 'https://github.com/ckaestne/CompatSiteswaps')
    await expect(link).toHaveAttribute('target', '_blank')
  },
}

/** Text without an address renders as it was written, line breaks included. */
export const PlainText: Story = {
  args: { children: 'Tricks to warm up with.\nOne line each.' },
}
