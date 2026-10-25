import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import { HelpLink } from './HelpLink'

const meta = {
  component: HelpLink,
  tags: ['ai-generated'],
  args: { topic: 'tags', label: 'What tags are for, and how they differ from lists' },
} satisfies Meta<typeof HelpLink>

export default meta
type Story = StoryObj<typeof meta>

/**
 * Beside a heading: its name says what the help article covers here,
 * resting the mouse on it previews the article, the click opens it.
 */
export const Default: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const link = canvas.getByRole('link', {
      name: 'Help: What tags are for, and how they differ from lists',
    })
    await expect(link).toHaveAttribute('href', '/help/tags')
    await userEvent.hover(link)
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByText(/^A tag is a label you put on tricks/)).toBeVisible()
  },
}

/** Smaller, beside small print. */
export const Small: Story = { args: { size: 12 } }
