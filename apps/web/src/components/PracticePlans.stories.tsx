import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { nothingYet, signedIn } from '../../.storybook/msw-handlers'
import { PracticePlans } from './PracticePlans'

const meta = {
  component: PracticePlans,
  tags: ['ai-generated'],
} satisfies Meta<typeof PracticePlans>

export default meta
type Story = StoryObj<typeof meta>

/** The Up next queue, a plan for tomorrow, and one whose day has passed. */
export const WithPlans: Story = {
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Overdue')).toBeVisible()
  },
}

/** Nothing planned yet. */
export const NoneYet: Story = {
  beforeEach: ({ msw }) => {
    msw.use(...nothingYet)
  },
}
