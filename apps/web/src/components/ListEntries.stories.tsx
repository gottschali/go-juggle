import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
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
 * The owner's list on a wide screen: a table in the list's order, a handle
 * on each row to drag it elsewhere, and the goals the list sets on a trick
 * under its row.
 */
export const Owned: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('button', { name: 'Drag 531 to reorder' })).toBeVisible()
    await expect(canvas.getByText('Qualify 531 in front of the club')).toBeVisible()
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
    const rows = canvasElement.querySelectorAll<HTMLElement>('tr.mantine-datatable-row')
    await expect(within(rows[0]).getByRole('link', { name: 'Cascade' })).toBeVisible()
    await expect(within(rows[1]).getByRole('link', { name: '531' })).toBeVisible()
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
