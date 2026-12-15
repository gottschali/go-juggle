import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { signedInAdmin, trick441 } from '../../.storybook/msw-handlers'
import { trickHref } from '../lib/routes'
import AdminPage from './AdminPage'

const meta = {
  component: AdminPage,
  tags: ['ai-generated'],
  beforeEach: ({ msw }) => {
    msw.use(signedInAdmin)
  },
} satisfies Meta<typeof AdminPage>

export default meta
type Story = StoryObj<typeof meta>

/**
 * An admin's view: the statistics, the open feedback to handle (resolved
 * messages behind a switch), and the accounts.
 */
export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    await expect(
      await canvas.findByText('Could the trainer count down before it starts?'),
    ).toBeVisible()
    await expect(canvas.getByText(/visitor@example\.com · from \/about/)).toBeVisible()
    await expect(canvas.queryByText('The 441 animation looked wrong.')).toBeNull()
    await userEvent.click(canvas.getByRole('switch', { name: 'Show resolved' }))
    await expect(await canvas.findByText('The 441 animation looked wrong.')).toBeVisible()
    await expect(canvas.getByRole('link', { name: 'Open reported trick' })).toHaveAttribute(
      'href',
      trickHref(trick441.id),
    )
    await expect(canvas.getByRole('button', { name: 'Reopen' })).toBeVisible()
  },
}
