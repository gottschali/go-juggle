import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { libraryRows } from '../../.storybook/msw-handlers'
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

/** No tricks yet. */
export const Empty: Story = { args: { rows: [], noRecordsText: 'No tricks yet' } }

/** On a phone the rows become cards. */
export const OnAPhone: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
}
