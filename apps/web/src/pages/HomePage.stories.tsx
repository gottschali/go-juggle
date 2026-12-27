import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { signedIn } from '../../.storybook/msw-handlers'
import { HomePage } from './HomePage'

const meta = {
  component: HomePage,
  tags: ['ai-generated'],
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof HomePage>

export default meta
type Story = StoryObj<typeof meta>

/** A first visit: the pitch, a preview per section, and what Go Juggle leaves to other sites. */
export const SignedOut: Story = {
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByRole('heading', { level: 1, name: 'Go Juggle' })).toBeVisible()
    await expect(canvas.getByRole('link', { name: 'Explore tricks and lists' })).toBeVisible()
    // The sections further down come as the page is scrolled, or with a key press.
    await expect(
      await canvas.findByText('Try a siteswap', undefined, { timeout: 10_000 }),
    ).toBeVisible()
    await expect(canvas.queryByRole('heading', { name: "What it's not" })).toBeNull()
    await userEvent.keyboard('{Tab}')
    await expect(
      await canvas.findByRole('heading', { name: "What it's not" }, { timeout: 10_000 }),
    ).toBeVisible()
  },
}

/** A returning juggler: their practice first, and the landing page's sections further down. */
export const SignedIn: Story = {
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
  },
  play: async ({ canvas, userEvent }) => {
    await expect(
      await canvas.findByRole('heading', { name: 'Your practice' }, { timeout: 10_000 }),
    ).toBeVisible()
    await expect(canvas.queryByRole('heading', { level: 1, name: 'Go Juggle' })).toBeNull()
    await expect(canvas.queryByRole('heading', { name: 'Use it your way' })).toBeNull()
    await userEvent.keyboard('{Tab}')
    await expect(
      await canvas.findByRole('heading', { name: 'Use it your way' }, { timeout: 10_000 }),
    ).toBeVisible()
    await expect(await canvas.findAllByRole('region', { name: 'From the blog' })).toHaveLength(1)
  },
}
