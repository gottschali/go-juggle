import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import { http, passkeyList, signedIn } from '../../.storybook/msw-handlers'
import { PasskeySettings } from './PasskeySettings'

const meta = {
  component: PasskeySettings,
  tags: ['ai-generated'],
  beforeEach({ msw }) {
    msw.use(signedIn)
  },
} satisfies Meta<typeof PasskeySettings>

export default meta
type Story = StoryObj<typeof meta>

/** An account with passkeys: each with when it was added and last used, renamed or removed from its menu. */
export const WithPasskeys: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(await canvas.findByText('iCloud Keychain')).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'More actions for iCloud Keychain' }))
    const page = within(canvasElement.ownerDocument.body)
    await expect(await page.findByRole('menuitem', { name: 'Rename' })).toBeVisible()
  },
}

/** An account that signs in with its password alone: what a passkey is, and the button to add one. */
export const NoPasskeys: Story = {
  beforeEach({ msw }) {
    msw.use(
      http.get('/auth/passkeys', ({ response }) =>
        response(200).json({ ...passkeyList, passkeys: [] }),
      ),
    )
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/No passkeys yet/)).toBeVisible()
  },
}
