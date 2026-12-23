import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { SiteswapRearrange } from './SiteswapRearrange'

const meta = {
  component: SiteswapRearrange,
  tags: ['ai-generated'],
} satisfies Meta<typeof SiteswapRearrange>

export default meta
type Story = StoryObj<typeof meta>

/** Throws that do not juggle in their own order, put in one that does, with an arrow per throw. */
export const Rearranged: Story = {
  args: { throws: '57391' },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole('img', { name: '57391 rearranged into 97531' }, { timeout: 10_000 }),
    ).toBeVisible()
  },
}

/** An average that is not whole: no order of the throws juggles. */
export const NotWhole: Story = {
  args: { throws: '57390' },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('The average is not a whole number')).toBeVisible()
  },
}

/** Something that is no sequence of plain throws, such as a sync pattern. */
export const NotThrows: Story = {
  args: { throws: '(4,2x)*' },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Not a sequence of throws')).toBeVisible()
  },
}
