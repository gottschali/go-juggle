import type { Meta, StoryObj } from '@storybook/react-vite'
import { PatternSupportMatrix } from './PatternSupportMatrix'

const meta = {
  component: PatternSupportMatrix,
  tags: ['ai-generated'],
} satisfies Meta<typeof PatternSupportMatrix>

export default meta
type Story = StoryObj<typeof meta>

/** Beside an input's error: what the app handles, with the kind the pattern needs in bold. */
export const SyncPatternInAnAsyncApp: Story = {
  args: { supports: ['multiplex'], needed: ['sync'] },
}

/** Comparing apps: one that handles every kind of notation. */
export const EverythingSupported: Story = {
  args: { supports: ['sync', 'multiplex', 'passing', 'polyrhythm'] },
}
