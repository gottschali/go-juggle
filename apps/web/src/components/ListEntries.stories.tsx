import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor, within } from 'storybook/test'
import { http, lists, signedIn } from '../../.storybook/msw-handlers'
import { ListEntries } from './ListEntries'

/** Each story starts from the device's default layout, and leaves it so. */
const clearStoredLayout = () => {
  localStorage.removeItem('table-layout')
  return () => localStorage.removeItem('table-layout')
}

const meta = {
  component: ListEntries,
  tags: ['ai-generated'],
  args: { list: lists[0] },
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
    return clearStoredLayout()
  },
} satisfies Meta<typeof ListEntries>

export default meta
type Story = StoryObj<typeof meta>

/**
 * The owner's list on a wide screen: a table in the list's order, opening
 * with a note, a handle on each row to drag it elsewhere, a trick's note
 * under its name, and the goals the list sets on a trick under its row.
 */
export const Owned: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('button', { name: 'Drag 531 to reorder' })).toBeVisible()
    await expect(canvas.getByText(/Start here: every pattern/)).toBeVisible()
    await expect(canvas.getByText('Keep the 5 at eye height.')).toBeVisible()
    await expect(canvas.getByText('Qualify 531 in front of the club')).toBeVisible()
  },
}

/** Writing a note between the tricks: the Note button opens a field, Add appends it. */
export const AddingANote: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Note' }))
    const add = canvas.getByRole('button', { name: 'Add' })
    await expect(add).toBeDisabled()
    await userEvent.type(canvas.getByRole('textbox', { name: 'Note' }), 'Warm up first')
    await userEvent.click(add)
    await waitFor(() => expect(canvas.queryByRole('textbox', { name: 'Note' })).toBeNull())
  },
}

/** The owner's list on a phone: a card per trick, with its pattern and its goals. */
export const OwnedOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
}

/** Dragging a trick into a new place (here with the keyboard) shows the new order at once. */
export const Reordering: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const handle = await canvas.findByRole('button', { name: 'Drag 531 to reorder' })
    handle.focus()
    await userEvent.keyboard(' ')
    await userEvent.keyboard('{ArrowDown}')
    await userEvent.keyboard(' ')
    // The first row is the note the list opens with.
    const rows = canvasElement.querySelectorAll<HTMLElement>('tr.mantine-datatable-row')
    await expect(within(rows[1]).getByRole('link', { name: 'Cascade' })).toBeVisible()
    await expect(within(rows[2]).getByRole('link', { name: '531' })).toBeVisible()
  },
}

/**
 * The owner's list sorted by a column (from the page's URL): shown sorted,
 * notes last, without drag handles, with the way back to the list's order and "Save
 * as list order", which keeps the sort and returns to the list's order.
 */
export const Sorted: Story = {
  args: { sort: { columnAccessor: 'name', direction: 'asc' }, onSortChange: fn() },
  play: async ({ canvas, canvasElement, args, userEvent }) => {
    const save = await canvas.findByRole('button', { name: 'Save as list order' })
    await expect(canvas.queryByRole('button', { name: /to reorder/ })).toBeNull()
    const rows = canvasElement.querySelectorAll<HTMLElement>('tr.mantine-datatable-row')
    await expect(within(rows[0]).getByRole('link', { name: '441' })).toBeVisible()
    await userEvent.click(save)
    await waitFor(() =>
      expect(args.onSortChange).toHaveBeenCalledWith({
        columnAccessor: 'position',
        direction: 'asc',
      }),
    )
  },
}

/** Someone else's list: in its order, but with no handles or actions to change it. */
export const NotOwned: Story = {
  args: { list: lists[3] },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('link', { name: 'Cascade' })).toBeVisible()
    await expect(canvas.queryByRole('button', { name: /to reorder/ })).toBeNull()
  },
}

/** An owner's list with nothing on it yet: the picker to add the first trick. */
export const Empty: Story = {
  beforeEach: ({ msw }) => {
    msw.use(http.get('/lists/{id}/items', ({ response }) => response(200).json([])))
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/No tricks yet/)).toBeVisible()
  },
}
