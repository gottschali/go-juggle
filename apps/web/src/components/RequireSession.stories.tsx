import { Text } from '@mantine/core'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { signedIn } from '../../.storybook/msw-handlers'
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
