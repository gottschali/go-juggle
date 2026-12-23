import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { cascadeMovement } from '../../.storybook/msw-handlers'
import { ChoreoEditorPanel } from './ChoreoEditorPanel'

const meta = {
  component: ChoreoEditorPanel,
  tags: ['ai-generated'],
  args: {
    doc: cascadeMovement,
    selected: null,
    onChange: fn(),
    mirror: false,
    onMirrorChange: fn(),
    fullPeriod: 6,
  },
} satisfies Meta<typeof ChoreoEditorPanel>

export default meta
type Story = StoryObj<typeof meta>

/** The editor just opened: nothing selected yet, the whole-movement tools offered. */
export const NothingSelected: Story = {}

/** A catch selected: its place in numbers, and a point to add to the carry after it. */
export const CatchSelected: Story = {
  args: { selected: { hand: 0, slot: 0, kind: 'cat', index: 0 } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Add carry via' }))
    const [doc, selected] = (args.onChange as ReturnType<typeof fn>).mock.calls[0]
    expect(doc.events[0][0].carryVia).toHaveLength(2)
    expect(selected).toEqual({ hand: 0, slot: 0, kind: 'carryVia', index: 0 })
  },
}

/** A via selected while editing symmetrically: removing it takes the left hand's way along. */
export const MirroredVia: Story = {
  args: { selected: { hand: 0, slot: 0, kind: 'carryVia', index: 0 }, mirror: true },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Remove' }))
    const [doc] = (args.onChange as ReturnType<typeof fn>).mock.calls[0]
    expect(doc.events[0][0].carryVia).toEqual([])
    expect(doc.events[1][0].carryVia).toEqual([])
  },
}

/** A movement shared by the pattern's events: Each event gives every event its own points. */
export const PointsForEachEvent: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByText('Each event'))
    const [doc] = (args.onChange as ReturnType<typeof fn>).mock.calls[0]
    expect(doc.period).toBe(6)
    expect(doc.events[0]).toHaveLength(3)
  },
}

/** A movement that already has a slot for every event of its pattern: nothing to choose. */
export const EveryEventItsSlot: Story = {
  args: { fullPeriod: 2 },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText('Points for')).toBeNull()
  },
}

/**
 * A symmetric pattern (3) whose left hand lacks the right's carry via: copying
 * the right hand onto the left gives the left the same way, mirrored.
 */
export const CopyOneSide: Story = {
  args: {
    throws: [
      { beat: 0, hand: 0, index: 0, height: 3, to: 1, prop: 0, orbit: 0 },
      { beat: 1, hand: 1, index: 0, height: 3, to: 0, prop: 1, orbit: 0 },
    ],
  },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Right onto left' }))
    const [doc] = (args.onChange as ReturnType<typeof fn>).mock.calls[0]
    expect(doc.events[1][0].carryVia).toEqual([[-22, 0, 90]])
  },
}
