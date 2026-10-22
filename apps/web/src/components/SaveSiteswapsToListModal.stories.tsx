import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { nothingYet } from '../../.storybook/msw-handlers'
import { SaveSiteswapsToListModal } from './SaveSiteswapsToListModal'

const meta = {
  component: SaveSiteswapsToListModal,
  tags: ['ai-generated'],
  args: {
    opened: true,
    onClose: fn(),
    notations: ['3', '441', '531', '51'],
    defaultName: 'Generated: 3 balls, period up to 3',
  },
} satisfies Meta<typeof SaveSiteswapsToListModal>

export default meta
type Story = StoryObj<typeof meta>

/** Generator results saved as a new list, named after the search that found them. */
export const AsANewList: Story = {
  play: async ({ canvasElement, userEvent }) => {
    const dialog = within(
      await within(canvasElement.ownerDocument.body).findByRole('dialog', {
        name: 'Save patterns to a list',
      }),
    )
    await expect(dialog.getByRole('textbox', { name: /Name/ })).toHaveValue(
      'Generated: 3 balls, period up to 3',
    )
    await userEvent.click(dialog.getByRole('button', { name: /Save|Create/ }))
    await expect(await dialog.findByText(/4/)).toBeVisible()
  },
}

/** A user without lists: only a new list is offered. */
export const NoListsYet: Story = {
  beforeEach: ({ msw }) => {
    msw.use(...nothingYet)
  },
}
