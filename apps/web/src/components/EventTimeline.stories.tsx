import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import type { TimelineModel } from '../lib/eventTimeline'
import { EventTimeline } from './EventTimeline'

// The box, (4,2x)(2x,4), over one loop of 8 beats: each hand holds its 4
// and passes a 2x across, a dwell of about 1.3 beats.
const box: TimelineModel = {
  length: 8,
  unit: 1,
  lanes: [
    { id: 'right', label: 'Right' },
    { id: 'left', label: 'Left' },
  ],
  events: [
    { id: '0:0.7', lane: 0, start: 0, end: 0.7, at: null, label: '' },
    { id: '0:2', lane: 0, start: 0.7, end: 2, at: 2, label: '4' },
    { id: '0:4', lane: 0, start: 2.7, end: 4, at: 4, label: '2x' },
    { id: '0:6', lane: 0, start: 4.7, end: 6, at: 6, label: '4' },
    { id: '0:8', lane: 0, start: 6.7, end: 8, at: 8, label: '2x' },
    { id: '1:2', lane: 1, start: 0.7, end: 2, at: 2, label: '2x' },
    { id: '1:4', lane: 1, start: 2.7, end: 4, at: 4, label: '4' },
    { id: '1:6', lane: 1, start: 4.7, end: 6, at: 6, label: '2x' },
    { id: '1:8', lane: 1, start: 6.7, end: 8, at: 8, label: '4' },
  ],
  flights: [
    { from: 0, to: 0, at: 2, catchAt: 4.7, thrownBy: '0:2', caughtBy: '0:6' },
    { from: 0, to: 1, at: 4, catchAt: 4.7, thrownBy: '0:4', caughtBy: '1:6' },
    { from: 0, to: 0, at: 6, catchAt: 8.7, thrownBy: '0:6', caughtBy: '0:2' },
    { from: 0, to: 1, at: 8, catchAt: 8.7, thrownBy: '0:8', caughtBy: '1:2' },
    { from: 1, to: 0, at: 2, catchAt: 2.7, thrownBy: '1:2', caughtBy: '0:4' },
    { from: 1, to: 1, at: 4, catchAt: 6.7, thrownBy: '1:4', caughtBy: '1:8' },
    { from: 1, to: 0, at: 6, catchAt: 6.7, thrownBy: '1:6', caughtBy: '0:8' },
    { from: 1, to: 1, at: 8, catchAt: 10.7, thrownBy: '1:8', caughtBy: '1:4' },
  ],
}

const meta = {
  component: EventTimeline,
  tags: ['ai-generated'],
  args: { model: box, onSeek: fn(), onSelect: fn() },
} satisfies Meta<typeof EventTimeline>

export default meta
type Story = StoryObj<typeof meta>

/** Under an animation, nothing picked yet: the playhead where the animation is. */
export const Playing: Story = {
  args: { beatNow: () => 3.2 },
}

/** An event picked: its block stands out, and the animation was put at its throw. */
export const EventSelected: Story = {
  args: { selected: '1:4' },
  play: async ({ args, canvasElement, userEvent }) => {
    const block = canvasElement.querySelectorAll('rect')[2]
    await userEvent.pointer({ keys: '[MouseLeft>]', target: block })
    await expect(args.onSelect).toHaveBeenCalledWith(box.events[2])
    await expect(args.onSeek).toHaveBeenCalledWith(4)
  },
}

/** A rule hovered in the rules panel: the events it touches lit, the rest faded (here, every 2x). */
export const RuleHighlighted: Story = {
  args: { highlighted: new Set(['0:4', '0:8', '1:2', '1:6']) },
}

/** In the review, events with a remark carry a dot at their throw, to find them again. */
export const WithRemarks: Story = {
  args: { marked: new Set(['0:4', '1:6']) },
}
