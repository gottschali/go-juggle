import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor } from 'storybook/test'
import { listEntries, listPathway } from '../../.storybook/msw-handlers'
import { pathwayStatus } from '../lib/pathway'
import { ListPathwayGraph } from './ListPathwayGraph'

const status = pathwayStatus(listEntries, listPathway.edges, new Set(listPathway.ticked))

const meta = {
  component: ListPathwayGraph,
  tags: ['ai-generated'],
  args: {
    entries: listEntries,
    edges: listPathway.edges,
    status,
    onAddEdge: fn(),
    onRemoveEdge: fn(),
  },
} satisfies Meta<typeof ListPathwayGraph>

export default meta
type Story = StoryObj<typeof meta>

/**
 * A reader's view of a learning path: each item under the ones it comes
 * after, with where they stand (done, next up, later). Tricks link to their
 * page; nothing is locked.
 */
export const Reading: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: /531.*Next up/ })).toBeVisible()
    await expect(canvas.getByText('Later')).toBeVisible()
  },
}

/**
 * The owner editing connections: pick an item, then the one that comes
 * after it. The dashed line is a prerequisite the tricks' pages suggest,
 * and clicking it accepts it; clicking a solid line takes it away.
 */
export const Editing: Story = {
  args: { editable: true, suggestions: listPathway.suggestions },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: /441.*Done/ }))
    await expect(canvas.getByText(/Choose what comes after/)).toBeVisible()
    // An arrow from the picked item follows the pointer until the other end is chosen.
    await userEvent.hover(canvas.getByRole('button', { name: /Mills' Mess.*Later/ }))
    await expect(canvas.getByTestId('pathway-pending-edge')).toBeInTheDocument()
    await userEvent.click(canvas.getByRole('button', { name: /Mills' Mess.*Later/ }))
    await expect(args.onAddEdge).toHaveBeenCalled()
    await userEvent.click(
      canvas.getByRole('button', { name: /Add the suggested connection: 531 after 441/ }),
    )
    await expect(args.onAddEdge).toHaveBeenCalledTimes(2)
  },
}

/** Independent steps wrap inside the phone viewport in list order. */
export const NoConnections: Story = {
  args: { edges: [], status: pathwayStatus(listEntries, [], new Set()) },
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  play: async ({ canvas }) => {
    const graph = canvas.getByTestId('list-pathway-graph')
    await waitFor(() => expect(graph.scrollWidth).toBeLessThanOrEqual(graph.clientWidth))
  },
}
