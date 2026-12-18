import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { expect } from 'storybook/test'
import { TrickNotationInput } from './TrickNotationInput'

const meta = {
  component: TrickNotationInput,
  tags: ['ai-generated'],
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    return <TrickNotationInput {...args} value={value} onChange={setValue} />
  },
  args: { value: '', onChange: () => {} },
} satisfies Meta<typeof TrickNotationInput>

export default meta
type Story = StoryObj<typeof meta>

/** A solo pattern: the siteswap field, as before. */
export const Siteswap: Story = { args: { value: '531' } }

/** A passing pattern typed as rows: an input per juggler. */
export const JugglerRows: Story = {
  args: { value: '3B 3 3 | 3A 3 3' },
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole('textbox', { name: 'Juggler A' })).toHaveValue('3B 3 3')
    await userEvent.type(canvas.getByRole('textbox', { name: 'Juggler A' }), ' 3')
    await expect(canvas.getByRole('textbox', { name: 'Juggler A' })).toHaveValue('3B 3 3 3')
    await userEvent.clear(canvas.getByRole('textbox', { name: 'Juggler A' }))
    await userEvent.type(canvas.getByRole('textbox', { name: 'Juggler A' }), '3B 3 3')
    await userEvent.click(canvas.getByRole('button', { name: 'Add juggler' }))
    await expect(canvas.getByRole('textbox', { name: 'Juggler C' })).toHaveValue('')
    await userEvent.click(canvas.getByRole('button', { name: 'Edit as text' }))
    await expect(canvas.getByRole('textbox', { name: 'Notation' })).toHaveValue(
      '3B 3 3 | 3A 3 3 | ',
    )
    // and back, from rows typed as text
    await userEvent.click(canvas.getByRole('button', { name: 'Edit as juggler rows' }))
    await expect(canvas.getByRole('textbox', { name: 'Juggler C' })).toBeInTheDocument()
  },
}

/** A stored passing pattern, <3p33|3p33>: opens on its rows, worked out by the analysis. */
export const StoredPassing: Story = {
  args: { value: '<3p33|3p33>' },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('textbox', { name: 'Juggler B' })).toHaveValue('3A 3 3')
  },
}
