import type { Meta, StoryObj } from '@storybook/react-vite'
import { useArgs } from 'storybook/preview-api'
import { expect, fn } from 'storybook/test'
import { cascade, signedIn } from '../../.storybook/msw-handlers'
import { TrickPicker } from './TrickPicker'

const meta = {
  component: TrickPicker,
  tags: ['ai-generated'],
  args: { value: '', onChange: fn() },
  // Controlled, as in the log form: the picked trick follows the picker.
  render: function Render(args) {
    const [, updateArgs] = useArgs<typeof args>()
    return (
      <TrickPicker
        {...args}
        onChange={(value, label) => {
          args.onChange(value, label)
          updateArgs({ value })
        }}
      />
    )
  },
} satisfies Meta<typeof TrickPicker>

export default meta
type Story = StoryObj<typeof meta>

/** Logging practice: the tricks practiced last are one tap away, the rest a search. */
export const RecentChips: Story = {
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
  },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(await canvas.findByText('Cascade'))
    await expect(args.onChange).toHaveBeenCalledWith(cascade.id, 'Cascade')
  },
}

/** A trick already picked. */
export const Picked: Story = { args: { value: cascade.id } }

/** In a plan, leaving out the tricks it already has. */
export const Excluding: Story = { args: { exclude: new Set([cascade.id]) } }
