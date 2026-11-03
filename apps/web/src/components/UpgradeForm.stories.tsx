import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { UpgradeForm } from './UpgradeForm'

const meta = {
  component: UpgradeForm,
  tags: ['ai-generated'],
  args: { onDone: fn() },
} satisfies Meta<typeof UpgradeForm>

export default meta
type Story = StoryObj<typeof meta>

/** Where a guest keeps their practice: an email, a username and a password on the same user. */
export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Keep my practice' }))
    await expect(await canvas.findByText('Enter an email address')).toBeVisible()
  },
}
