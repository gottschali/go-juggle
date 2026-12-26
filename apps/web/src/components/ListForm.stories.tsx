import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { ListForm } from './ListForm'

const meta = {
  component: ListForm,
  tags: ['ai-generated'],
  args: { submitLabel: 'Create list', pending: false, error: null, onSubmit: fn() },
} satisfies Meta<typeof ListForm>

export default meta
type Story = StoryObj<typeof meta>

/** Creating a list: a name is required, everything else has a default. */
export const New: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Create list' }))
    await expect(await canvas.findByText('Give the list a name')).toBeVisible()
    await expect(args.onSubmit).not.toHaveBeenCalled()

    await userEvent.type(canvas.getByRole('textbox', { name: /Name/ }), '  Club passing  ')
    await userEvent.click(canvas.getByRole('radio', { name: 'Shared by link' }))
    await expect(canvas.getByText(/how far along its goals are/)).toBeVisible()
    await userEvent.click(canvas.getByRole('radio', { name: 'Public' }))
    await expect(canvas.getByText(/Your goals are hidden/)).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Create list' }))
    await expect(args.onSubmit).toHaveBeenCalledWith(
      { name: 'Club passing', description: '', icon: 'ListBullets', visibility: 'public' },
      expect.anything(),
    )
  },
}

/** Editing a list whose icon is an emoji: the icon select stays disabled until it's cleared. */
export const EditingWithEmoji: Story = {
  args: {
    submitLabel: 'Save',
    initial: {
      name: 'Show routine',
      description: 'The five-minute set for the club show.',
      icon: '🎪',
      visibility: 'shared',
    },
  },
}

/** A list for a prop: its tricks are shown with it. */
export const ForAProp: Story = {
  args: { submitLabel: 'Save', initial: { name: 'Club tricks', prop: 'clubs' } },
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByRole('combobox', { name: 'Juggled with' })).toHaveValue('Clubs')
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }))
    await expect(args.onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ prop: 'clubs' }),
      expect.anything(),
    )
  },
}

/** What the server said when saving failed, above the button. */
export const SaveFailed: Story = {
  args: { initial: { name: 'Three-ball basics' }, error: 'A list with this name already exists' },
}

/** While the save is in flight. */
export const Saving: Story = { args: { initial: { name: 'Three-ball basics' }, pending: true } }
