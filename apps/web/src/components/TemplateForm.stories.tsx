import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { TemplateForm } from './TemplateForm'

const meta = {
  component: TemplateForm,
  tags: ['ai-generated'],
  args: { submitLabel: 'Create routine', pending: false, error: null, onSubmit: fn() },
} satisfies Meta<typeof TemplateForm>

export default meta
type Story = StoryObj<typeof meta>

/** A new routine: only the name is required. */
export const New: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Create routine' }))
    await expect(await canvas.findByText('Give the routine a name')).toBeVisible()
    await userEvent.type(canvas.getByRole('textbox', { name: /Name/ }), 'Evening routine')
    await userEvent.click(canvas.getByRole('button', { name: 'Create routine' }))
    await expect(args.onSubmit).toHaveBeenCalledWith(
      { name: 'Evening routine', description: '', icon: 'ListBullets' },
      expect.anything(),
    )
  },
}

/** Editing a routine's name, description and icon on its page. */
export const Editing: Story = {
  args: {
    submitLabel: 'Save',
    initial: { name: 'Morning warm-up', description: 'Cascade, then 441, then 531', icon: 'Fire' },
  },
}

/** Saving failed: the server's message above the button. */
export const SaveFailed: Story = {
  args: { initial: { name: 'Morning warm-up' }, error: 'Network unreachable' },
}
