import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { http, libraryRows, trick531, signedIn } from '../../.storybook/msw-handlers'
import { ALL_ROWS } from '../lib/paging'
import { emptyTrickFilter } from '../lib/trickFilter'
import { TrickTable } from './TrickTable'

const meta = {
  component: TrickTable,
  tags: ['ai-generated'],
  args: { rows: libraryRows, onPick: fn() },
} satisfies Meta<typeof TrickTable>

export default meta
type Story = StoryObj<typeof meta>

/** The trick library: search, filter by props and tags, sort; a row opens its trick. */
export const Library: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByPlaceholderText('Name or siteswap'), 'show')
    await expect(await canvas.findByText('Shower')).toBeVisible()
    await expect(canvas.queryByText('Cascade')).not.toBeInTheDocument()
  },
}

/** Rows with checkboxes, for acting on many tricks at once. */
export const Selecting: Story = {
  args: { selection: { selectedIds: [libraryRows[0].trick.id], onChange: fn() } },
}

/** A list's tricks, where when each was last practiced isn't the point. */
export const WithoutLastPracticed: Story = { args: { withoutLastPracticed: true } }

/** Every trick on one page: "All" in the pager. */
export const AllOnOnePage: Story = {
  args: {
    view: {
      filter: emptyTrickFilter,
      sort: { columnAccessor: 'name', direction: 'asc' },
      page: 1,
      pageSize: ALL_ROWS,
    },
    onViewChange: fn(),
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Shower')).toBeVisible()
    await expect(canvas.getByText('Cascade')).toBeVisible()
  },
}

/** No tricks yet. */
export const Empty: Story = { args: { rows: [], noRecordsText: 'No tricks yet' } }

/** On a phone the rows become cards. */
export const OnAPhone: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
}

/** The library combines a personal best with an inclusive range of practice days. */
export const FilteringByPractice: Story = {
  args: {
    practiceFilters: true,
    initialFilter: {
      practice: { practiced: { mode: 'during', from: '2026-10-12', through: '2026-10-18' } },
    },
  },
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
    msw.use(
      http.post('/stats/trick-matches', async ({ request, response }) => {
        const { record, practiced } = await request.json()
        expect(practiced).toEqual({
          mode: 'during',
          from: new Date('2026-10-12T00:00:00').toISOString(),
          until: new Date('2026-10-19T00:00:00').toISOString(),
        })
        const matches =
          record?.metric === 'catches' &&
          record.side === 'left' &&
          record.min === 100 &&
          record.max === 250
        return response(200).json(
          matches ? [trick531.id] : libraryRows.map(({ trick }) => trick.id),
        )
      }),
    )
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(canvas.getByRole('button', { name: 'Advanced (1)' }))
    const dialog = within(await body.findByRole('dialog', { name: 'Advanced filters' }))
    await userEvent.click(dialog.getByText('Duration'))
    await expect(dialog.getByLabelText('Minimum seconds')).toBeVisible()
    await userEvent.click(dialog.getByText('Catches', { exact: true }))
    await userEvent.click(dialog.getByText('L', { exact: true }))
    await userEvent.type(dialog.getByLabelText('Minimum catches'), '100')
    await userEvent.type(dialog.getByLabelText('Maximum catches'), '250')
    await expect(await canvas.findByText('531', { selector: 'p' })).toBeVisible()
    await expect(canvas.queryByText('Shower')).not.toBeInTheDocument()
    await userEvent.click(dialog.getByRole('button', { name: 'Done' }))
  },
}
