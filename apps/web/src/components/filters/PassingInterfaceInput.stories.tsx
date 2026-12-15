import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { expect, fn, within } from 'storybook/test'
import { PassingInterfaceInput } from './PassingInterfaceInput'

const meta = {
  component: PassingInterfaceInput,
  tags: ['ai-generated'],
  args: { value: '', onChange: fn(), maxLength: 11 },
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    return (
      <PassingInterfaceInput
        {...args}
        value={value}
        onChange={(next) => {
          setValue(next)
          args.onChange(next)
        }}
      />
    )
  },
} satisfies Meta<typeof PassingInterfaceInput>

export default meta
type Story = StoryObj<typeof meta>

/** No interface yet: the initial three beats are one pass and two selves. */
export const Empty: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Set a passing interface' }))
    await expect(args.onChange).toHaveBeenLastCalledWith('pss')
    await userEvent.click(canvas.getByRole('button', { name: 'Add two beats' }))
    await expect(args.onChange).toHaveBeenLastCalledWith('pss??')
  },
}

/**
 * The 3-count's interface, a pass and two selves: a tile picks its beat,
 * and the period stays odd as beats come and go two at a time.
 */
export const ThreeCount: Story = {
  args: { value: 'pss' },
  play: async ({ canvas, canvasElement, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Beat 2: Self' }))
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(await body.findByRole('menuitem', { name: /Either/ }))
    await expect(args.onChange).toHaveBeenLastCalledWith('p?s')
    await userEvent.click(canvas.getByRole('button', { name: 'Remove two beats' }))
    await expect(args.onChange).toHaveBeenLastCalledWith('p')
  },
}

/** At the longest period the generator takes, no more beats can be added. */
export const Longest: Story = {
  args: { value: 'pssssssssss' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Add two beats' })).toBeDisabled()
  },
}
