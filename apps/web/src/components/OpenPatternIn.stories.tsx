import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import { OpenPatternIn } from './OpenPatternIn'

const meta = {
  component: OpenPatternIn,
  tags: ['ai-generated'],
  args: { pattern: '531' },
} satisfies Meta<typeof OpenPatternIn>

export default meta
type Story = StoryObj<typeof meta>

/** On a siteswap's info page: opened, each site links to the pattern in a new tab. */
export const Opened: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Open in' }))
    const menu = within(canvasElement.ownerDocument.body)
    const records = await menu.findByRole('menuitem', { name: /Juggling Records/ })
    await expect(records).toHaveAttribute(
      'href',
      'https://www.juggling-records.com/search?keywords=531',
    )
    await expect(records).toHaveAttribute('target', '_blank')
  },
}

/** A passing pattern: passist is opened with its number of jugglers. */
export const Passing: Story = {
  args: { pattern: '<3p|3p>', jugglers: 2 },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Open in' }))
    const menu = within(canvasElement.ownerDocument.body)
    await expect(await menu.findByRole('menuitem', { name: /passist/ })).toHaveAttribute(
      'href',
      'https://www.passist.org/siteswap/%3C3p%7C3p%3E?jugglers=2',
    )
  },
}
