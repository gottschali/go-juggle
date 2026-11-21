import type { Meta, StoryObj } from '@storybook/react-vite'
import { DEFAULT_THROW_STYLE } from '@gojuggle/animator-core'
import { expect, fn, userEvent, within } from 'storybook/test'
import { BeatStylesMenu } from './BeatStylesMenu'

const cascade = [
  { key: '0|0', label: 'Beat 1, right hand: the 3', multiplex: false },
  { key: '1|1', label: 'Beat 2, left hand: the 3', multiplex: false },
  { key: '2|0', label: 'Beat 3, right hand: the 3', multiplex: false },
]

const meta = {
  component: BeatStylesMenu,
  tags: ['ai-generated'],
  args: {
    throws: cascade,
    style: DEFAULT_THROW_STYLE,
    onStyleChange: fn(),
    throwStyles: {},
    onThrowStylesChange: fn(),
  },
  parameters: { layout: 'centered' },
} satisfies Meta<typeof BeatStylesMenu>

export default meta
type Story = StoryObj<typeof meta>

/** Choosing a style keeps the menu open, so several can be changed in one visit. */
export const StaysOpenWhileEditing: Story = {
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Throw and catch styles' }),
    )
    const throwStyle = await body.findByRole('radiogroup', { name: 'Throw style' })
    await userEvent.click(within(throwStyle).getByLabelText('Claw'))
    await expect(args.onStyleChange).toHaveBeenCalledWith({ ...DEFAULT_THROW_STYLE, throw: 'claw' })
    await expect(body.getByRole('radiogroup', { name: 'Catch style' })).toBeVisible()
  },
}

/** The per-throw styles stay folded away until asked for. */
export const EachThrowFolded: Story = {
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Throw and catch styles' }),
    )
    await expect(await body.findByRole('button', { name: 'Style each throw' })).toBeVisible()
  },
}

/** A throw with a style of its own: the per-throw list is open and says how many differ, and Reset clears them. */
export const WithExceptions: Story = {
  args: {
    style: { ...DEFAULT_THROW_STYLE, catch: 'penguin' },
    throwStyles: { '1|1': { throw: 'claw' } },
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Throw and catch styles' }),
    )
    await expect(await body.findByRole('button', { name: /1 differ/ })).toBeVisible()
    await expect(body.getByRole('button', { name: 'Reset' })).toBeEnabled()
  },
}

/** A multiplex pattern also offers how its props sit in the hand, for all throws and per throw. */
export const Multiplex: Story = {
  args: {
    throws: [
      { key: '0|0|0', label: 'Beat 1, right hand: the 4', multiplex: true },
      { key: '0|0|1', label: 'Beat 1, right hand: the 2', multiplex: true },
      { key: '1|1|0', label: 'Beat 2, left hand: the 3', multiplex: false },
    ],
  },
}
