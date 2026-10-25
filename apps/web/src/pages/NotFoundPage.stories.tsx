import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import NotFoundPage from './NotFoundPage'

const meta = {
  component: NotFoundPage,
  tags: ['ai-generated'],
  parameters: { layout: 'fullscreen', route: '/apps/old-tool?pattern=531' },
} satisfies Meta<typeof NotFoundPage>

export default meta
type Story = StoryObj<typeof meta>

/**
 * A URL no route matches, opened directly (the visit's first page): the
 * address asked for, the ways on, and a report whose email carries the
 * address. No Back, since there is nothing in the app to go back to.
 */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: 'Back' })).toBeNull()
    await expect(canvas.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible()
    await expect(canvas.getByText('404 Not Found: /apps/old-tool?pattern=531')).toBeVisible()
    const report = canvas.getByRole('link', { name: 'Email the report' })
    await expect(report.getAttribute('href')).toMatch(/^mailto:post@juggle\.ch\?/)
    await expect(decodeURIComponent(report.getAttribute('href')!)).toContain('/apps/old-tool')
  },
}

/** Reached from another page of the app, say a stale link: Back returns there. */
export const FromAnotherPage: Story = {
  parameters: { route: ['/apps/info', '/apps/old-tool?pattern=531'] },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Back' }))
    await expect(await canvas.findByText('404 Not Found: /apps/info')).toBeVisible()
  },
}
