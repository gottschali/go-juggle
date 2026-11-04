import type { Meta, StoryObj } from '@storybook/react-vite'
import { millsMess } from '../../.storybook/msw-handlers'
import { ANIMATOR_DEFAULTS, withPreset } from '../lib/animatorSettings'
import { TrickAnimationBar } from './TrickAnimationBar'

const millsMessSettings = withPreset(ANIMATOR_DEFAULTS, 'millsmess')

const meta = {
  component: TrickAnimationBar,
  tags: ['ai-generated'],
  args: { trick: millsMess, settings: millsMessSettings },
} satisfies Meta<typeof TrickAnimationBar>

export default meta
type Story = StoryObj<typeof meta>

/** The owner changed the animator from the defaults: saving makes them the trick's own. */
export const Unsaved: Story = {}

/** The animator shows what the trick already stores: nothing to save, and back to the defaults is offered. */
export const Saved: Story = {
  args: { trick: { ...millsMess, animation: { preset: 'millsmess' } } },
}

/** Someone else's trick, opened from its page: it only links back. */
export const NotYours: Story = {
  args: { trick: { ...millsMess, owned: false } },
}
