import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, waitFor, within } from 'storybook/test'
import { lists, nothingYet, trick531, signedIn } from '../../.storybook/msw-handlers'
import { SaveToListMenu } from './SaveToListMenu'

const meta = {
  component: SaveToListMenu,
  tags: ['ai-generated'],
  args: { trickId: trick531.id },
} satisfies Meta<typeof SaveToListMenu>

export default meta
type Story = StoryObj<typeof meta>

/**
 * On a trick's page: the user's own lists as checkboxes (a followed list
 * isn't theirs to add to), "New list...", and their routines.
 */
export const OnATrick: Story = {
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Saved (1)' }))
    const menu = within(await within(canvasElement.ownerDocument.body).findByRole('menu'))
    // The menu fades in.
    await waitFor(() => expect(menu.getByRole('menuitem', { name: lists[0].name })).toBeVisible())
    await expect(menu.queryByText(lists[3].name)).not.toBeInTheDocument()
    await expect(await menu.findByRole('menuitem', { name: 'Morning warm-up' })).toBeVisible()
  },
}

/** A user with no lists or routines: only "New list...". */
export const NoListsYet: Story = {
  beforeEach: ({ msw }) => {
    msw.use(...nothingYet)
  },
}
