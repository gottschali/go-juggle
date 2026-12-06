import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { BarEditor } from './BarEditor'

const meta = {
  component: BarEditor,
  tags: ['ai-generated'],
  args: { value: null, siteswap: '7441', onSave: fn() },
} satisfies Meta<typeof BarEditor>

export default meta
type Story = StoryObj<typeof meta>

/** A target the juggler must clear with each hand. */
export const EachHandSeparately: Story = {
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(canvas.getByText('Left', { exact: true }))
    await userEvent.click(canvas.getByText('Right', { exact: true }))
    await expect(canvas.getByText('Each hand separately')).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }))
    await expect(args.onSave).toHaveBeenCalledWith(
      expect.objectContaining({ side: 'both', target: 50 }),
      false,
    )
  },
}
