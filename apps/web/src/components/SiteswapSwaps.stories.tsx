import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, waitFor } from 'storybook/test'
import { SiteswapSwaps } from './SiteswapSwaps'

const meta = {
  component: SiteswapSwaps,
  tags: ['ai-generated'],
} satisfies Meta<typeof SiteswapSwaps>

export default meta
type Story = StoryObj<typeof meta>

/**
 * In a help article or post, with a field to start from another pattern:
 * picking the first and second beat of 333 swaps where they land, giving 423.
 */
export const Swapping: Story = {
  args: { pattern: '3' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Beat 1' }))
    await userEvent.click(canvas.getByRole('button', { name: 'Beat 2' }))
    await waitFor(() => expect(canvas.getByRole('link', { name: '423' })).toBeVisible(), {
      timeout: 10_000,
    })
    await userEvent.click(canvas.getByRole('button', { name: 'Back to 333' }))
    await expect(canvas.getByRole('link', { name: '333' })).toBeVisible()
  },
}

/** Frozen on one pattern, for a text about that pattern: no field, the reset icon beside it. */
export const Frozen: Story = {
  args: { pattern: '531', frozen: true },
  play: async ({ canvas }) => {
    await expect(canvas.queryByLabelText('Siteswap pattern')).toBeNull()
    await expect(canvas.getByRole('button', { name: 'Back to 531' })).toBeDisabled()
  },
}
