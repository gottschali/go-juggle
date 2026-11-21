import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { LibraryOnboarding } from './LibraryOnboarding'

const meta = {
  component: LibraryOnboarding,
  tags: ['ai-generated'],
  args: { onImport: fn() },
} satisfies Meta<typeof LibraryOnboarding>

export default meta
type Story = StoryObj<typeof meta>

/**
 * The trick library when the user has no tricks yet, shown in place of
 * the table: how to get some, with the import action large.
 */
export const Empty: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Import your records' }))
    await expect(args.onImport).toHaveBeenCalled()
    await expect(canvas.getByRole('link', { name: 'Browse public lists' })).toHaveAttribute(
      'href',
      '/apps/lists',
    )
  },
}
