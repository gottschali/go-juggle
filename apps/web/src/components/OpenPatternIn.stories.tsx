import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, waitFor, within } from 'storybook/test'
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

/** A trick that links to its records page opens that page, not a search. */
export const WithRecordsPage: Story = {
  args: { recordsUrl: 'https://www.juggling-records.com/pattern?p=1735' },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Open in' }))
    const menu = within(canvasElement.ownerDocument.body)
    await expect(await menu.findByRole('menuitem', { name: /Juggling Records/ })).toHaveAttribute(
      'href',
      'https://www.juggling-records.com/pattern?p=1735',
    )
  },
}

/** A passing pattern: passist is opened with its number of jugglers, once the pattern is analysed. */
export const Passing: Story = {
  args: { pattern: '<3p|3p>' },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Open in' }))
    const menu = within(canvasElement.ownerDocument.body)
    const passist = await menu.findByRole('menuitem', { name: /passist/ })
    await waitFor(
      () =>
        expect(passist).toHaveAttribute(
          'href',
          'https://www.passist.org/siteswap/%3C3p%7C3p%3E?jugglers=2',
        ),
      { timeout: 5000 },
    )
  },
}

/** On the info page itself: the page you are on is left out of the list. */
export const WithoutThePageItIsOn: Story = {
  args: { without: 'info' },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Open in' }))
    const menu = within(canvasElement.ownerDocument.body)
    await expect(await menu.findByRole('menuitem', { name: /Graph/ })).toBeInTheDocument()
    await expect(menu.queryByRole('menuitem', { name: /^Info/ })).not.toBeInTheDocument()
  },
}
