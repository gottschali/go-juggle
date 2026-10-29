import { Anchor } from '@mantine/core'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Link } from 'react-router-dom'
import { expect, within } from 'storybook/test'
import { helpHref } from '../lib/routes'
import { HelpPreview } from './HelpPreview'

const meta = {
  component: HelpPreview,
  tags: ['ai-generated'],
  args: {
    topic: 'goals',
    children: (
      <Anchor component={Link} to={helpHref('goals')}>
        goals
      </Anchor>
    ),
  },
} satisfies Meta<typeof HelpPreview>

export default meta
type Story = StoryObj<typeof meta>

/**
 * A link to a help article in the app's own text: resting the mouse on it
 * previews the article (its icon, title and first paragraph), a click
 * opens it.
 */
export const Default: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const link = canvas.getByRole('link', { name: 'goals' })
    await expect(link).toHaveAttribute('href', '/help/goals')
    await userEvent.hover(link)
    const body = within(canvasElement.ownerDocument.body)
    // The previews are their own chunk, which the first story may still be loading.
    await expect(
      await body.findByText(/^A goal is what you are aiming for/, {}, { timeout: 5000 }),
    ).toBeVisible()
    await expect(body.getByText('Goals')).toBeVisible()
  },
}

/** An article whose front matter gives a summary: the preview shows it instead. */
export const WithSummary: Story = {
  args: {
    topic: 'plans',
    children: (
      <Anchor component={Link} to={helpHref('plans')}>
        plans and routines
      </Anchor>
    ),
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.hover(canvas.getByRole('link', { name: 'plans and routines' }))
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByText(/the up next queue/)).toBeVisible()
  },
}
