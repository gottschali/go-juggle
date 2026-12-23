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

/** Where a guest keeps their practice: an email, a username and a passkey on the same user. */
export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Keep my practice with a passkey' }))
    await expect(await canvas.findByText('Enter an email address')).toBeVisible()
  },
}

/** A password instead of a passkey, for a browser or device that has none to offer. */
export const WithPassword: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Use a password instead' }))
    await expect(await canvas.findByLabelText(/Password/)).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Keep my practice' }))
    // The field's description, and now its error too.
    await expect(await canvas.findAllByText('Use 8 to 72 characters')).toHaveLength(2)
  },
}
