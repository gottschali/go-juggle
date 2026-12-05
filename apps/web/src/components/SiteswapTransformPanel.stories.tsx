import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import SiteswapTransformPanel from './SiteswapTransformPanel'

const meta = {
  component: SiteswapTransformPanel,
  tags: ['ai-generated'],
} satisfies Meta<typeof SiteswapTransformPanel>

export default meta
type Story = StoryObj<typeof meta>

/** Compare a synchronous pattern with the two ways to stagger its hands. */
export const SyncToAsync: Story = {
  parameters: { route: '/apps/transform?tool=slide&pattern=%284x%2C2x%29' },
  play: async ({ canvas }) => {
    for (const name of [
      'Original ladder diagram of (4x,2x)',
      'Slid ladder diagram of 3',
      'Slid ladder diagram of 51',
    ]) {
      const ladder = await canvas.findByRole('img', { name }, { timeout: 10_000 })
      await expect(within(ladder).getByText('6', { exact: true })).toBeVisible()
    }
  },
}

/** Follow the crossing 1 as sliding a hand reduces its flight time to zero. */
export const BlockedSlide: Story = {
  parameters: { route: '/apps/transform?tool=slide&pattern=441' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Slide left hand' }, { timeout: 10_000 }),
    )
    await expect(await canvas.findByText(/would have to land on the same beat/)).toBeVisible()
    await expect(canvas.getAllByText('0x', { exact: true })).toHaveLength(2)
  },
}
