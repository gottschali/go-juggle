import { Group, TextInput } from '@mantine/core'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { AddButton } from './AddButton'

const meta = {
  component: AddButton,
  tags: ['ai-generated'],
  args: { label: 'Add link' },
} satisfies Meta<typeof AddButton>

export default meta
type Story = StoryObj<typeof meta>

/**
 * The end of a row of fields that adds one thing, as in the library's
 * "add a trick" row: it submits the form around it.
 */
export const SubmitsItsForm: Story = {
  render: (args) => {
    const onSubmit = fn((e: React.FormEvent) => e.preventDefault())
    return (
      <form onSubmit={onSubmit}>
        <Group gap="xs" wrap="nowrap">
          <TextInput aria-label="Link URL" placeholder="https://..." flex={1} />
          <AddButton {...args} />
        </Group>
      </form>
    )
  },
  play: async ({ canvas, userEvent }) => {
    // Storybook renders at a desktop width, where the labelled button shows.
    await userEvent.click(canvas.getByRole('button', { name: 'Add link' }))
  },
}

/** Beside small fields, as in the forms on a trick's page. */
export const Small: Story = {
  args: { size: 'xs', variant: 'light', onClick: fn() },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Add link' }))
    await expect(args.onClick).toHaveBeenCalledOnce()
  },
}

/** Nothing to add yet. */
export const Disabled: Story = {
  args: { disabled: true },
}
