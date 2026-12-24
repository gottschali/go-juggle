import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fireEvent, within } from 'storybook/test'
import { SiteswapLink } from './SiteswapLink'

const meta = {
  component: SiteswapLink,
  tags: ['ai-generated'],
} satisfies Meta<typeof SiteswapLink>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  args: { pattern: '531' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: '531' })).toHaveAttribute(
      'href',
      '/apps/info?pattern=531',
    )
  },
}

export const Multiplex: Story = { args: { pattern: '[43]14' } }

export const WithLabel: Story = { args: { pattern: '441', children: 'the 441' } }

/**
 * A right click (a long press on a phone) opens the pattern in another app,
 * or copies it, since the menu takes the place of selecting the text; an app
 * that cannot handle the pattern's notation is greyed out once the pattern
 * is analysed.
 */
export const OpenIn: Story = {
  args: { pattern: '[43]14' },
  play: async ({ canvas }) => {
    // At a point inside the page: at its corner, the menu's anchor counts as off screen.
    fireEvent.contextMenu(canvas.getByRole('link', { name: '[43]14' }), {
      clientX: 20,
      clientY: 20,
    })
    const body = within(canvas.getByRole('link').ownerDocument.body)
    await expect(await body.findByRole('menuitem', { name: /Cards/ })).toBeEnabled()
    await expect(await body.findByRole('menuitem', { name: 'Copy' })).toBeEnabled()
  },
}
