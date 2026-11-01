import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'
import { warningColor } from '../colors'
import { ErrorAlert, ErrorText } from './ErrorAlert'

const meta = {
  component: ErrorAlert,
  tags: ['ai-generated'],
  args: { error: new Error('There is already a list with this name.') },
} satisfies Meta<typeof ErrorAlert>

export default meta
type Story = StoryObj<typeof meta>

/** Under a form whose save failed: what did not happen, and the server's reason. */
export const WithTitle: Story = { args: { title: 'Could not save list' } }

/** Inside a modal's form or a card, where a full-size alert would crowd it. */
export const Compact: Story = { args: { title: 'Could not save', compact: true } }

/**
 * A failure the page has already recovered from (a reorder the server
 * refused, and the order reloaded): a warning the user can dismiss, which
 * resets the mutation.
 */
export const Dismissible: Story = {
  args: {
    error: new Error('The entry was moved elsewhere.'),
    color: warningColor,
    compact: true,
    withCloseButton: true,
    onClose: fn(),
  },
}

/** `ErrorText`: the same failure as a line of small text, in a popover or a menu. */
export const AsText: Story = {
  render: ({ error }) => <ErrorText error={error} maw={240} />,
}
