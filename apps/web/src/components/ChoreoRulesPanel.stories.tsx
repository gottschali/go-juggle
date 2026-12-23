import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { ChoreoRulesPanel } from './ChoreoRulesPanel'

const meta = {
  component: ChoreoRulesPanel,
  tags: ['ai-generated'],
  args: { rules: [], onChange: fn() },
} satisfies Meta<typeof ChoreoRulesPanel>

export default meta
type Story = StoryObj<typeof meta>

/** A trick with no moves of its own yet: pick a move before adding a rule. */
export const NoMoves: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Add a move' }))
    expect(args.onChange).not.toHaveBeenCalled()
    await userEvent.click(canvas.getByRole('button', { name: 'Slam (move)' }))
    expect(args.onChange).toHaveBeenCalledWith([{ select: {}, mods: [{ id: 'slam' }] }])
  },
}

/**
 * Moves picked by the throws they make or catch, as the review's tricks
 * have them: the 4x thrown from under the other arm, the 2x caught at its peak
 * by the left hand, a circle round the other hand's prop with its parameters.
 */
export const Moves: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Circle round a prop' }))
    await userEvent.type(canvas.getByRole('textbox', { name: 'Search' }), 'reverse')
    await userEvent.click(canvas.getByRole('button', { name: /Reverse .*modifier/ }))
    expect(args.onChange).toHaveBeenCalledWith([
      ...args.rules.slice(0, 2),
      { select: { height: 2 }, mods: [{ id: 'reverse' }] },
    ])
  },
  args: {
    rules: [
      { select: { height: 4, crossing: true }, mods: [{ id: 'crossunder' }] },
      { select: { hand: 1, caught: { height: 2, crossing: true } }, mods: [{ id: 'peakcatch' }] },
      {
        select: { height: 2 },
        mods: [{ id: 'circleround', params: { turn: 'inward', radius: 16 } }],
      },
    ],
  },
}

/** The lone 4 of (4,0)([44],[44]) as a column in the middle: the events that throw one prop. */
export const SingleThrows: Story = {
  args: { rules: [{ select: { multiplex: false }, mods: [{ id: 'middlecolumn' }] }] },
}

/**
 * A rule with ops of its own and one picked by a beat of the ladder: the
 * first shows as JSON, the second in the form with its beat.
 */
export const OpsAndBeats: Story = {
  args: {
    rules: [
      { select: { hand: 0 }, at: 'catch', ops: [{ op: 'offset', v: [0, 0, 30] }] },
      { select: { hand: 0, event: { cycle: 8, i: 2 } }, mods: [{ id: 'outside' }] },
    ],
  },
  play: async ({ canvas }) => {
    expect(canvas.getByRole('textbox', { name: 'The rule as JSON' })).toBeInTheDocument()
    expect(canvas.getByRole('textbox', { name: 'On beat' })).toHaveValue('2')
    expect(canvas.getByRole('textbox', { name: 'of every' })).toHaveValue('8')
  },
}

/** A throw typed as siteswap writes it: 2T picks the tossed 2s, 4x the crossing 4s. */
export const ThrowNotation: Story = {
  args: { rules: [{ select: {}, mods: [{ id: 'slam' }] }] },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Throwing a' }), '2T')
    const calls = (args.onChange as ReturnType<typeof fn>).mock.calls
    expect(calls[calls.length - 1][0][0].select).toEqual({ height: 2, tossed: true })
  },
}
