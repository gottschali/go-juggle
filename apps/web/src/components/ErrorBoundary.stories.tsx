import { Text } from '@mantine/core'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { ErrorBoundary } from './ErrorBoundary'

function Broken(): never {
  throw new Error('Cannot read properties of undefined (reading "siteswap")')
}

const meta = {
  component: ErrorBoundary,
  tags: ['ai-generated'],
} satisfies Meta<typeof ErrorBoundary>

export default meta
type Story = StoryObj<typeof meta>

/** Around the whole app: a render that throws shows the juggling error page instead of nothing. */
export const Caught: Story = {
  args: { children: <Broken /> },
  // The boundary logs what it caught; that's the point here, not a failure.
  beforeEach: () => {
    const error = console.error
    console.error = () => {}
    return () => {
      console.error = error
    }
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/reading "siteswap"/)).toBeVisible()
  },
}

/** Nothing wrong: the children as they are. */
export const Fine: Story = { args: { children: <Text>The app</Text> } }
