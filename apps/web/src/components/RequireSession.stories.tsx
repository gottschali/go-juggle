import { Text } from '@mantine/core'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { signedIn } from '../../.storybook/msw-handlers'
import { PracticePreview } from './landing/LandingPreviews'
import { SignedOutPitch } from './landing/SignedOutPitch'
import { RequireSession } from './RequireSession'

const meta = {
  component: RequireSession,
  tags: ['ai-generated'],
  args: { children: <Text>Your practice log</Text> },
} satisfies Meta<typeof RequireSession>

export default meta
type Story = StoryObj<typeof meta>

/** The preview's default handlers answer `auth/me` with a 204 (nobody signed in). */
export const SignedOut: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('button', { name: 'Log in' })).toBeVisible()
    await expect(canvas.queryByText('Your practice log')).not.toBeInTheDocument()
  },
}

export const SignedIn: Story = {
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Your practice log')).toBeVisible()
  },
}

/**
 * A page worth explaining before asking for an account: what it does,
 * a preview with example data, and the form beside them.
 */
export const SignedOutWithPitch: Story = {
  args: {
    signedOut: (
      <SignedOutPitch title="Practice with a plan" preview={<PracticePreview />}>
        Log catches or time for each trick and see how it adds up.
      </SignedOutPitch>
    ),
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Practice with a plan')).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Log in' })).toBeVisible()
    await expect(canvas.queryByText('Your practice log')).not.toBeInTheDocument()
  },
}
