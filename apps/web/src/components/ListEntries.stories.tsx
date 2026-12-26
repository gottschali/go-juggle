import type { Meta, StoryObj } from '@storybook/react-vite'
import { useArgs } from 'storybook/preview-api'
import { expect, fn, waitFor, within } from 'storybook/test'
import {
  fourHandedList,
  fourHandedListEntries,
  http,
  listEntries,
  lists,
  sharedTrick,
  sharedTrickList,
  signedIn,
} from '../../.storybook/msw-handlers'
import { trickHref } from '../lib/routes'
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
  render: function Render(args) {
    const [, updateArgs] = useArgs<typeof args>()
    return (
      <ListEntries
        {...args}
        onSortChange={(sort) => {
          args.onSortChange?.(sort)
          updateArgs({ sort })
        }}
        onViewChange={(view) => updateArgs({ view })}
      />
    )
  },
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

/** Writing a note between the tricks: the Note button opens the note editor, Save appends it. */
export const AddingANote: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Note' }))
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'))
    const add = dialog.getByRole('button', { name: 'Save' })
    await expect(add).toBeDisabled()
    await userEvent.type(dialog.getByRole('textbox', { name: 'Note' }), 'Warm up first')
    await userEvent.click(add)
    await waitFor(() =>
      expect(within(canvasElement.ownerDocument.body).queryByRole('dialog')).toBeNull(),
    )
  },
}

/** The owner's list on a phone: a card per trick, with its siteswap and goals. */
export const OwnedOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
}

/**
 * On a phone, with the swipe view experiment wired in: "Swipe"
 * above the layout controls opens the list as full-screen cards.
 */
export const SwipeThroughOnAPhone: Story = {
  args: { onSwipe: fn() },
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Swipe' }))
    await expect(args.onSwipe).toHaveBeenCalledOnce()
  },
}

const moveRequests = fn()

/** A second keyboard drag uses the positions fetched after the first move rebalances the list. */
export const Reordering: Story = {
  beforeEach: ({ msw }) => {
    moveRequests.mockClear()
    let entries = listEntries
    msw.use(
      http.get('/lists/{id}/items', ({ response }) => response(200).json(entries)),
      http.post('/lists/{id}/items/{itemId}/move', async ({ request, response }) => {
        moveRequests(await request.json())
        if (entries === listEntries) {
          const [note, first, second, ...rest] = entries
          entries = [note, second, first, ...rest].map((entry, i) => ({
            ...entry,
            position: `b0${i}`,
          }))
        } else {
          const [note, first, second, third, ...rest] = entries
          entries = [note, first, third, second, ...rest]
        }
        return response(200).json({ position: 'b02' })
      }),
    )
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const drag531Down = async () => {
      const handle = await canvas.findByRole('button', { name: 'Drag 531 to reorder' })
      await waitFor(() => expect(handle).toHaveAttribute('aria-disabled', 'false'))
      handle.focus()
      await userEvent.keyboard(' ')
      await userEvent.keyboard('{ArrowDown}')
      await userEvent.keyboard(' ')
    }

    await drag531Down()
    // The first row is the note the list opens with.
    await waitFor(() => {
      const rows = canvasElement.querySelectorAll<HTMLElement>('tr.mantine-datatable-row')
      expect(within(rows[1]).getByRole('link', { name: 'Cascade' })).toBeVisible()
      expect(within(rows[2]).getByRole('link', { name: '531' })).toBeVisible()
    })
    await drag531Down()
    await waitFor(() =>
      expect(moveRequests).toHaveBeenNthCalledWith(2, { after: 'b03', before: 'b04' }),
    )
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

/** In a passing list, sorting by interface brings compatible tricks together. */
export const PassingInterfaces: Story = {
  args: { list: fourHandedList, sort: { columnAccessor: 'passingInterface', direction: 'asc' } },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get('/lists/{id}/items', ({ response }) => response(200).json(fourHandedListEntries)),
    )
    localStorage.removeItem('list-show-passing-interface')
    return () => localStorage.removeItem('list-show-passing-interface')
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body)
    const table = within(await canvas.findByRole('table'))
    await expect(table.queryByRole('button', { name: /^Passing Interface/ })).toBeNull()
    await userEvent.click(canvas.getByRole('button', { name: 'Table settings' }))
    await userEvent.click(await body.findByRole('menuitemcheckbox', { name: 'Passing Interface' }))
    await expect(table.getByRole('button', { name: /^Passing Interface/ })).toBeVisible()
    await expect(table.getAllByRole('link').map((link) => link.textContent)).toEqual([
      '8 club pps',
      '7 club three count',
      'French 3 count',
    ])
  },
}

/** Sort a list using the viewer's latest practice dates for its entries. */
export const RecentlyPracticed: Story = {
  args: { sort: { columnAccessor: 'lastPracticedAt', direction: 'desc' }, onSortChange: fn() },
  beforeEach: ({ msw }) => {
    const entries = listEntries.map((entry, i) =>
      i === 2 ? { ...entry, lastPracticedAt: '2026-04-01T12:00:00Z' } : entry,
    )
    msw.use(http.get('/lists/{id}/items', ({ response }) => response(200).json(entries)))
  },
  play: async ({ canvas }) => {
    const table = await canvas.findByRole('table')
    await waitFor(() => {
      const [, firstEntry] = within(table).getAllByRole('row')
      expect(within(firstEntry).getByRole('link', { name: 'Cascade' })).toBeVisible()
    })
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
    await expect(await canvas.findByText(/Nothing on the list yet/)).toBeVisible()
  },
}

/**
 * A learning-path list in the list view: items in a valid learning order,
 * each with what it comes after and where the viewer stands. The owner can
 * switch the path off. "I can do this" is in the learning path layout only.
 */
export const LearningPath: Story = {
  args: { list: { ...lists[0], mode: 'pathway' } },
  play: async ({ canvas }) => {
    await expect(await canvas.findAllByText('Next up')).not.toHaveLength(0)
    await expect(canvas.queryByRole('button', { name: 'Drag 531 to reorder' })).toBeNull()
    await expect(canvas.getByRole('button', { name: 'Show as learning path' })).toBeVisible()
    await expect(canvas.queryByRole('checkbox', { name: /I can do/ })).toBeNull()
  },
}

/**
 * The same path as a graph, the third option of the Cards / Table toggle
 * (`?view=graph`); the owner can switch connection editing on, and an item
 * without goals has "I can do this".
 */
export const LearningPathGraph: Story = {
  args: { list: { ...lists[0], mode: 'pathway' }, view: 'graph' },
  play: async ({ canvas }) => {
    await expect(await canvas.findByTestId('list-pathway-graph')).toBeVisible()
    await expect(
      (await canvas.findAllByRole('checkbox', { name: /^I can do / })).length,
    ).toBeGreaterThan(0)
    await expect(canvas.getByRole('switch', { name: 'Edit connections' })).not.toBeChecked()
    await expect(canvas.getByRole('button', { name: 'Show as learning path' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(canvas.getByRole('button', { name: 'Show as table' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  },
}

/** A trick link from a shared list carries the list along to the trick page. */
export const SharedListTrickLink: Story = {
  args: { list: sharedTrickList },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get('/lists/{id}/items', ({ response }) =>
        response(200).json(
          listEntries
            .filter((entry) => entry.trick)
            .slice(0, 1)
            .map((entry) => ({ ...entry, trick: sharedTrick, goals: [] })),
        ),
      ),
    )
    return clearStoredLayout()
  },
  play: async ({ canvas }) => {
    const link = await canvas.findByRole('link', { name: 'Learning cascade' })
    await expect(link).toHaveAttribute('href', trickHref(sharedTrick.id, sharedTrickList.id))
  },
}

/** On a list for clubs, a trick done with anything opens with clubs; one that names its prop is left to it. */
export const ListForAProp: Story = {
  args: { list: { ...lists[0], prop: 'clubs' } },
  beforeEach: ({ msw }) => {
    const [first, second] = listEntries.filter((entry) => entry.trick)
    msw.use(
      http.get('/lists/{id}/items', ({ response }) =>
        response(200).json([
          { ...first, trick: { ...first.trick!, name: 'Any prop', prop: null }, goals: [] },
          { ...second, trick: { ...second.trick!, name: 'With rings', prop: 'rings' }, goals: [] },
        ]),
      ),
    )
    return clearStoredLayout()
  },
  play: async ({ canvas }) => {
    const any = await canvas.findByRole('link', { name: 'Any prop' })
    await expect(any.getAttribute('href')).toMatch(/\?prop=clubs$/)
    await expect(canvas.getByRole('link', { name: 'With rings' }).getAttribute('href')).not.toMatch(
      /prop=/,
    )
  },
}

/** The owner's own public list keeps its goals and the Goals sort; visitors don't get them from the server. */
export const PublicList: Story = {
  args: { list: { ...lists[0], visibility: 'public' } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('link', { name: '531' })).toBeVisible()
    await expect(await canvas.findByText('Qualify 531 in front of the club')).toBeVisible()
  },
}
