import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, waitFor, within } from 'storybook/test'
import { LoginButton } from './LoginButton'

const meta = {
  component: LoginButton,
  tags: ['ai-generated'],
} satisfies Meta<typeof LoginButton>

export default meta
type Story = StoryObj<typeof meta>

/** In the header, signed out: opens the login form in a modal. */
export const Default: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Log in' }))
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByRole('dialog', { name: 'Log in' })).toBeVisible()
  },
}

/** On a page that does more with an account, saying what for. */
export const WithLabel: Story = { args: { label: 'Log in to save your tricks', size: 'sm' } }

/**
 * Signed out, going on without an account: the login dialog's quiet guest
 * option starts a guest, kept in this browser, and the dialog closes.
 */
export const ContinueAsGuest: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Log in' }))
    const body = within(canvasElement.ownerDocument.body)
    const dialog = await body.findByRole('dialog', { name: 'Log in' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Continue as guest' }))
    await waitFor(() => expect(body.queryByRole('dialog', { name: 'Log in' })).toBeNull())
  },
}
