import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { JugglingErrorPage } from './JugglingErrorPage'

const crash = new Error('Cannot read properties of undefined (reading "siteswap")')
crash.stack = `${crash.name}: ${crash.message}
    at SiteswapInfo (SiteswapInfo.tsx:42:17)
    at renderWithHooks (react-dom.development.js:118:9)`

const meta = {
  component: JugglingErrorPage,
  tags: ['ai-generated'],
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof JugglingErrorPage>

export default meta
type Story = StoryObj<typeof meta>

/**
 * What the error boundary shows for a render that threw: the real error and
 * its stack, a retry that resets the boundary, and a report to email.
 */
export const Crash: Story = {
  args: { error: crash, onRetry: fn() },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByText(/reading "siteswap"\)\s+at SiteswapInfo/)).toBeVisible()
    await userEvent.type(canvas.getByLabelText('What were you doing?'), 'Opened 531')
    const href = canvas.getByRole('link', { name: 'Email the report' }).getAttribute('href')!
    await expect(decodeURIComponent(href)).toMatch(/Opened 531\n[\s\S]*at SiteswapInfo/)
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }))
    await expect(args.onRetry).toHaveBeenCalled()
  },
}

/** The router's error element, for a response a route threw: its status, in the explanation and the details. */
export const RouteResponse: Story = {
  args: {
    error: { status: 403, statusText: 'Forbidden', internal: false, data: 'Not your list' },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/\(error 403\)/)).toBeVisible()
    await expect(canvas.getByText(/403 Forbidden\s+Not your list/)).toBeVisible()
  },
}
