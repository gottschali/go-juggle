import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { signedIn } from '../../.storybook/msw-handlers'
import { PlanEntries } from './PlanEntries'

const meta = {
  component: PlanEntries,
  tags: ['ai-generated'],
  args: { sessionId: '01960000-0000-7000-8000-000000000901' },
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
  },
} satisfies Meta<typeof PlanEntries>

export default meta
type Story = StoryObj<typeof meta>

/** A session being run: the cascade is ticked off, so it is crossed off behind a check; 531 is still to do. */
export const Running: Story = {
  args: { live: true },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('img', { name: 'Done' })).toBeVisible()
    await expect(canvas.getByRole('link', { name: 'Cascade' })).toHaveStyle({
      textDecorationLine: 'line-through',
    })
    await expect(canvas.getByRole('link', { name: '531' })).not.toHaveStyle({
      textDecorationLine: 'line-through',
    })
  },
}
