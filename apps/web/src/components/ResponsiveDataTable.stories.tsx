import { Text } from '@mantine/core'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { ResponsiveDataTable } from './ResponsiveDataTable'

interface Record_ {
  id: string
  pattern: string
  props: number
  period: number
}

const records: Record_[] = [
  { id: '1', pattern: '531', props: 3, period: 3 },
  { id: '2', pattern: '441', props: 3, period: 3 },
  { id: '3', pattern: '97531', props: 5, period: 5 },
  { id: '4', pattern: '744', props: 5, period: 3 },
]

/**
 * Stories that choose a layout store it as the device's choice, as the
 * toggle does; it is taken back afterwards so the next story starts from
 * the default.
 */
const withStoredLayout = (layout?: 'cards' | 'table') => () => {
  if (layout) localStorage.setItem('table-layout', JSON.stringify(layout))
  else localStorage.removeItem('table-layout')
  return () => localStorage.removeItem('table-layout')
}

const meta = {
  component: ResponsiveDataTable<Record_>,
  tags: ['ai-generated'],
  beforeEach: withStoredLayout(),
  args: {
    records,
    columns: [
      { accessor: 'pattern', title: 'Pattern' },
      { accessor: 'props', title: 'Props' },
      { accessor: 'period', title: 'Period' },
    ],
    renderCard: (r: Record_) => (
      <Text size="sm">
        <b>{r.pattern}</b>: {r.props} props, period {r.period}
      </Text>
    ),
  },
} satisfies Meta<typeof ResponsiveDataTable<Record_>>

export default meta
// Typed from the component rather than `typeof meta`: StoryObj<typeof meta>
// takes the meta's args out of every member of DataTableProps (a large
// union), which took the type checker over two minutes and some 10 GB,
// more than a CI runner has.
type Story = StoryObj<typeof ResponsiveDataTable<Record_>>

/** On a wide screen it's mantine-datatable's table, with the Cards / Table toggle above it. */
export const Table: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('table')).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Show as table' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  },
}

/** On a phone each row is a card by default: what identifies the record first, then the rest. */
export const OnAPhone: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
}

/**
 * The toggle switches to cards on any screen, and the choice is kept for
 * every table on the device.
 */
export const SwitchingToCards: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Show as cards' }))
    await expect(canvas.queryByRole('table')).toBeNull()
    await expect(canvasElement.querySelectorAll('[data-card]')).toHaveLength(records.length)
    await expect(canvas.getByRole('button', { name: 'Show as cards' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(localStorage.getItem('table-layout')).toBe('"cards"')
  },
}

/** Cards chosen on a desktop: as many columns as fit. */
export const CardsOnADesktop: Story = {
  beforeEach: withStoredLayout('cards'),
}

/** Without `renderCard` the records are always a table, with no toggle. */
export const TableOnly: Story = {
  args: { renderCard: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('table')).toBeVisible()
    await expect(canvas.queryByRole('group', { name: 'Layout' })).toBeNull()
  },
}

/**
 * `sortable`: a handle leads each row, to drag the records into order (a
 * list's own order, say); the keyboard moves a focused handle with Space
 * and the arrow keys.
 */
export const Sortable: Story = {
  args: {
    sortable: { onMove: fn(), handleLabel: (r: Record_) => `Drag ${r.pattern} to reorder` },
  },
  play: async ({ args, canvas, userEvent }) => {
    canvas.getByRole('button', { name: 'Drag 531 to reorder' }).focus()
    await userEvent.keyboard(' ')
    await userEvent.keyboard('{ArrowDown}')
    await userEvent.keyboard(' ')
    await expect(args.sortable?.onMove).toHaveBeenCalledWith(0, 1)
  },
}

/** Sortable cards: the handle leads each card, and drags it as a whole. */
export const SortableCards: Story = {
  args: {
    sortable: { onMove: fn(), handleLabel: (r: Record_) => `Drag ${r.pattern} to reorder` },
  },
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  play: async ({ args, canvas, userEvent }) => {
    canvas.getByRole('button', { name: 'Drag 441 to reorder' }).focus()
    await userEvent.keyboard(' ')
    await userEvent.keyboard('{ArrowUp}')
    await userEvent.keyboard(' ')
    await expect(args.sortable?.onMove).toHaveBeenCalledWith(1, 0)
  },
}

/** Paged cards: which records are shown, how many a page holds, and the pages. */
export const PagedCards: Story = {
  beforeEach: withStoredLayout('cards'),
  args: {
    records: records.slice(0, 2),
    totalRecords: records.length,
    recordsPerPage: 2,
    recordsPerPageOptions: [2, 10],
    onRecordsPerPageChange: fn(),
    page: 1,
    onPageChange: fn(),
  },
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    await expect(canvas.getByText('Showing 1–2 of 4')).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: '2' }))
    await expect(args.onPageChange).toHaveBeenCalledWith(2)
    await userEvent.click(canvas.getByRole('combobox', { name: 'Results per page' }))
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(await body.findByRole('option', { name: '10 / page' }))
    await expect(args.onRecordsPerPageChange).toHaveBeenCalledWith(10)
  },
}
