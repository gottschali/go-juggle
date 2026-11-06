import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { DuplicateTricksModal } from './DuplicateTricksModal'
import { http } from '../../.storybook/msw-handlers'

const meta = {
  component: DuplicateTricksModal,
  tags: ['ai-generated'],
  args: { opened: true, onClose: fn() },
} satisfies Meta<typeof DuplicateTricksModal>

export default meta
type Story = StoryObj<typeof meta>

/** Tricks whose siteswaps are rotations of one pattern, offered for merging. */
export const OnePattern: Story = {
  play: async ({ canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body)
    const group = await body.findByTestId('duplicates-6631')
    await userEvent.click(within(group).getByRole('button', { name: 'Merge' }))
    await expect(await body.findByRole('dialog', { name: 'Merge 3 tricks' })).toBeVisible()
  },
}

/** None of the user's tricks share a pattern. */
export const NoDuplicates: Story = {
  beforeEach: ({ msw }) => {
    msw.use(http.get('/tricks/duplicates', ({ response }) => response(200).json([])))
  },
}
