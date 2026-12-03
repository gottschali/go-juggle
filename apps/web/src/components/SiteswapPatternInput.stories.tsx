import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { expect } from 'storybook/test'
import { SiteswapPatternInput } from './SiteswapPatternInput'

const meta = {
  component: SiteswapPatternInput,
  tags: ['ai-generated'],
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    return <SiteswapPatternInput {...args} value={value} onChange={setValue} />
  },
} satisfies Meta<typeof SiteswapPatternInput>

export default meta
type Story = StoryObj<typeof meta>

/** An input on its own, anywhere a pattern is typed: it only says whether the pattern is valid. */
export const Default: Story = {
  args: { value: '531', onChange: () => {} },
}

/** In an app that takes a pattern: a sync pattern the game cannot play says so, and what it can. */
export const UnsupportedNotation: Story = {
  args: { value: '(4,2x)*', onChange: () => {}, appId: 'game' },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/does not handle sync patterns/)).toBeVisible()
  },
}
