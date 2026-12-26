import { Anchor } from '@mantine/core'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Link } from 'react-router-dom'
import { expect, within } from 'storybook/test'
import { cascade, millsMess } from '../../.storybook/msw-handlers'
import { trickHref } from '../lib/routes'
import { TrickPreview } from './TrickPreview'

const meta = {
  component: TrickPreview,
  tags: ['ai-generated'],
  args: {
    trickId: cascade.id,
    trick: { ...cascade, description: 'The first pattern most jugglers learn.' },
    children: (
      <Anchor component={Link} to={trickHref(cascade.id)} size="sm">
        Cascade
      </Anchor>
    ),
  },
} satisfies Meta<typeof TrickPreview>

export default meta
type Story = StoryObj<typeof meta>

/**
 * A trick's name in a table row, where the row already has the trick:
 * resting the mouse on it previews the trick (its animation, prop count,
 * difficulty and description), a click opens it.
 */
export const Default: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const link = canvas.getByRole('link', { name: 'Cascade' })
    await expect(link).toHaveAttribute('href', trickHref(cascade.id))
    await userEvent.hover(link)
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByText('3 props · Difficulty 4/10')).toBeVisible()
    await expect(body.getByText('The first pattern most jugglers learn.')).toBeVisible()
  },
}

/**
 * A link that knows only the trick's id, as a practice log row does: the
 * trick is fetched once the preview opens. A trick with no siteswap shows
 * no animation.
 */
export const Fetched: Story = {
  args: {
    trickId: millsMess.id,
    trick: undefined,
    children: (
      <Anchor component={Link} to={trickHref(millsMess.id)} size="sm">
        Mills' Mess
      </Anchor>
    ),
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.hover(canvas.getByRole('link', { name: "Mills' Mess" }))
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByText('3 props · Difficulty 4/10')).toBeVisible()
    await expect(body.getAllByText("Mills' Mess")).toHaveLength(2)
  },
}
