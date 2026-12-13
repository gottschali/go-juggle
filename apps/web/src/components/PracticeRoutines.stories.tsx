import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { nothingYet, routines, signedIn } from '../../.storybook/msw-handlers'
import { PracticeRoutines } from './PracticeRoutines'

const meta = {
  component: PracticeRoutines,
  tags: ['ai-generated'],
} satisfies Meta<typeof PracticeRoutines>

export default meta
type Story = StoryObj<typeof meta>

/** The user's routines on the practice page, each one plannable for a day. */
export const WithRoutines: Story = {
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('link', { name: routines[0].name })).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Plan it' })).toBeVisible()
  },
}

/** No routines yet: the empty state, with the button to make one. */
export const NoneYet: Story = {
  beforeEach: ({ msw }) => {
    msw.use(...nothingYet)
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/No routines yet/)).toBeVisible()
  },
}
