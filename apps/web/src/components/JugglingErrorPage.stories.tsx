import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'
import { JugglingErrorPage } from './JugglingErrorPage'

const meta = {
  component: JugglingErrorPage,
  tags: ['ai-generated'],
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof JugglingErrorPage>

export default meta
type Story = StoryObj<typeof meta>

/** What the error boundary shows: the error, a way to copy it, and a retry. */
export const WithError: Story = {
  args: {
    error: new Error('Cannot read properties of undefined (reading "siteswap")'),
    onRetry: fn(),
  },
}

/** No error to show (the router's error page): the page's own juggling joke stands in. */
export const Default: Story = {}
