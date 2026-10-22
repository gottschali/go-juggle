import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { signedIn } from '../../.storybook/msw-handlers'
import { TemporaryListView } from './TemporaryListView'

const meta = {
  component: TemporaryListView,
  tags: ['ai-generated'],
  args: {
    list: {
      title: 'Ground states, 3 balls',
      description: 'From the state graph explorer.',
      patterns: ['3', '423', '441', '531'],
      source: { label: 'State graph', href: '/apps/state-graph' },
    },
  },
} satisfies Meta<typeof TemporaryListView>

export default meta
type Story = StoryObj<typeof meta>

/** Patterns another tool collected, not saved yet: logged out, saving means logging in first. */
export const SignedOut: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('link', { name: 'Save as list' })).toHaveAttribute(
      'href',
      '/apps/lists',
    )
  },
}

/** Logged in, the patterns can be saved as a real list. */
export const SignedIn: Story = {
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('button', { name: 'Save as list' })).toBeEnabled()
  },
}
