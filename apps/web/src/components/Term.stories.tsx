import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import { Term } from './Term'

const meta = {
  component: Term,
  tags: ['ai-generated'],
  args: { id: 'prime', children: 'prime' },
} satisfies Meta<typeof Term>

export default meta
type Story = StoryObj<typeof meta>

/**
 * A word in the app's own UI: resting the mouse on it shows the one-line
 * definition, a click opens the term's page.
 */
export const Default: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const word = canvas.getByRole('link', { name: 'prime' })
    await expect(word).toHaveAttribute('href', '/help/glossary/prime')
    await userEvent.hover(word)
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByText(/visits no state twice/)).toBeVisible()
  },
}

/** A term with a longer article: the definition says the click leads on to it. */
export const WithArticle: Story = {
  args: { id: 'scramblable', children: 'scramblable' },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.hover(canvas.getByRole('link', { name: 'scramblable' }))
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByText('Click for more.')).toBeVisible()
  },
}

/**
 * Inside something clickable of its own, such as a sortable column's
 * header: the word explains itself but leaves the click to the header.
 */
export const WithoutLink: Story = {
  args: { id: 'excited', children: 'Excited', link: false },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('link')).toBeNull()
    await expect(canvas.getByText('Excited')).toBeVisible()
  },
}
