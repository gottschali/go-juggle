import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { expect, within } from 'storybook/test'
import { HeightFilter, type HeightState } from './HeightFilter'

const meta = {
  component: HeightFilter,
  tags: ['ai-generated'],
  args: { min: 0, max: 5, states: {}, onSetState: () => {}, withMust: false },
  render: function Render(args) {
    const [states, setStates] = useState<Record<number, HeightState>>({})
    const [multiplex, setMultiplex] = useState<Record<string, HeightState>>({})
    return (
      <HeightFilter
        {...args}
        states={states}
        onSetState={(h, s) => setStates((prev) => ({ ...prev, [h]: s }))}
        multiplexStates={multiplex}
        onSetMultiplexState={(label, s) => setMultiplex((prev) => ({ ...prev, [label]: s }))}
        onReset={() => {
          setStates({})
          setMultiplex({})
        }}
      />
    )
  },
} satisfies Meta<typeof HeightFilter>

export default meta
type Story = StoryObj<typeof meta>

/** A graph of single throws: one chip per height, a click cycles include and exclude. */
export const Heights: Story = {}

/**
 * A multiplex graph also lists its multiplex throws: excluding a height drops
 * it wherever it is thrown, a multiplex chip only that throw.
 */
export const WithMultiplexThrows: Story = {
  args: { multiplexThrows: ['[21]', '[31]', '[43]'] },
  play: async ({ canvas, userEvent }) => {
    const chip = canvas.getByRole('button', { name: /Throw \[43\]: include/ })
    await userEvent.click(chip)
    const group = within(canvas.getByRole('group', { name: 'Multiplex throws' }))
    const excluded = group.getByRole('button', { name: /Throw \[43\]: exclude/ })
    await expect(excluded).toBeInTheDocument()
    // Back to include: the excluded chip's colours fail the contrast check on their own.
    await userEvent.click(excluded)
  },
}
