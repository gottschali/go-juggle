import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import type { InspectedEvent } from '../lib/eventInspect'
import { EventInspector } from './EventInspector'

// The right hand's 5 of 531, its throw moved up by a rule of the trick's own.
const five: InspectedEvent = {
  hand: 0,
  beat: 0,
  makes: '5',
  catches: '1',
  values: [
    { label: 'Catch', value: '33, 0, 100 cm', from: 'the Cascade preset', own: false },
    { label: 'Carry point 1', value: '22, 0, 90 cm', from: 'the Cascade preset', own: false },
    {
      label: 'Throw',
      value: '7, 0, 110 cm',
      from: 'the Cascade preset, moved by trick rule 1 (offset)',
      own: true,
    },
    { label: 'Catch pose', value: 'normal', from: 'the engine’s default', own: false },
    { label: 'Throw pose', value: 'normal', from: 'the engine’s default', own: false },
  ],
  defaults: [],
  scopes: [
    { value: 'event', label: 'This event only', select: { hand: 0, event: { cycle: 6, i: 0 } } },
    {
      value: 'hand',
      label: 'Every 5x of the right hand',
      select: { hand: 0, height: 5, crossing: true },
    },
    { value: 'all', label: 'Every 5x', select: { height: 5, crossing: true } },
  ],
}

const meta = {
  component: EventInspector,
  tags: ['ai-generated'],
  args: { event: five, onAddRule: fn() },
} satisfies Meta<typeof EventInspector>

export default meta
type Story = StoryObj<typeof meta>

/**
 * An event picked on the timeline: its values, the one a trick rule changed
 * in bold, and a move added for this event only.
 */
export const Picked: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Add Crossunder' }))
    await expect(args.onAddRule).toHaveBeenCalledWith({
      select: { hand: 0, event: { cycle: 6, i: 0 } },
      mods: [{ id: 'crossunder' }],
    })
  },
}

/**
 * The left hand's catch of a 1 thrown with the arms crossed (531 Mills Mess):
 * the engine handed it over. One click adds a rule that leaves that out here.
 */
export const EngineDefault: Story = {
  args: {
    event: {
      ...five,
      hand: 1,
      beat: 3,
      makes: '3',
      catches: '1',
      defaults: [
        {
          id: 'handoff',
          label: 'Hand-off',
          note: 'A 1 thrown with the arms crossed: this hand reaches to the other and takes the prop from it.',
          off: {
            select: { hand: 1, event: { cycle: 6, i: 3 } },
            ops: [{ op: 'nodefault', default: 'handoff' }],
          },
        },
      ],
    },
  },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Leave it out here' }))
    await expect(args.onAddRule).toHaveBeenCalledWith({
      select: { hand: 1, event: { cycle: 6, i: 3 } },
      ops: [{ op: 'nodefault', default: 'handoff' }],
    })
  },
}

/** In the review: the event's remarks, and one added from what was seen there. */
export const WithRemarks: Story = {
  args: {
    remarks: ['The 5 leaves too low'],
    onAddRemark: fn(),
    onRemoveRemark: fn(),
  },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByLabelText('Remark on this event'), 'The catch comes in late')
    await userEvent.click(canvas.getByRole('button', { name: 'Add remark' }))
    await expect(args.onAddRemark).toHaveBeenCalledWith('The catch comes in late')
  },
}
