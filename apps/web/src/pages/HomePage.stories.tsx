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
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('heading', { level: 1, name: 'Go Juggle' })).toBeVisible()
    await expect(canvas.getByRole('link', { name: 'Explore tricks and lists' })).toBeVisible()
    await expect(canvas.getByRole('heading', { name: "What it's not" })).toBeVisible()
  },
}

/** A returning juggler: their practice first, then the sections as plain links. */
export const SignedIn: Story = {
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('heading', { name: 'Your practice' })).toBeVisible()
    await expect(canvas.queryByRole('heading', { level: 1, name: 'Go Juggle' })).toBeNull()
  },
}
