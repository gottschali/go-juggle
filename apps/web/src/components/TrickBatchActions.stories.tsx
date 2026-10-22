import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import { cascade, lists, trick531 } from '../../.storybook/msw-handlers'
import { TrickBatchActions } from './TrickBatchActions'

const meta = {
  component: TrickBatchActions,
  tags: ['ai-generated'],
  args: { trickIds: [trick531.id, cascade.id] },
} satisfies Meta<typeof TrickBatchActions>

export default meta
type Story = StoryObj<typeof meta>

/** Tricks checked in the library: tag them all, or give them all a goal. */
export const InTheLibrary: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Set goal' }))
    await expect(await within(canvasElement.ownerDocument.body).findByRole('dialog')).toBeVisible()
  },
}

/** On a list's page, where a goal set for its tricks is gathered on the list. */
export const OnAList: Story = { args: { listId: lists[0].id } }
