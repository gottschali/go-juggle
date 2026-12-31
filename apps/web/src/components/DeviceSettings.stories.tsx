import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import { http, signedIn, watch } from '../../.storybook/msw-handlers'
import { DeviceSettings } from './DeviceSettings'

const meta = {
  component: DeviceSettings,
  tags: ['ai-generated'],
  beforeEach({ msw }) {
    msw.use(signedIn)
  },
} satisfies Meta<typeof DeviceSettings>

export default meta
type Story = StoryObj<typeof meta>

/** A paired watch: when it was connected and last used, removed from its menu. */
export const WithWatch: Story = {
  beforeEach({ msw }) {
    msw.use(http.get('/devices', ({ response }) => response(200).json([watch])))
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: `More actions for ${watch.name}` }),
    )
    const page = within(canvasElement.ownerDocument.body)
    await userEvent.click(await page.findByRole('menuitem', { name: 'Remove' }))
    await expect(await page.findByRole('dialog')).toBeInTheDocument()
  },
}

/** Nothing paired yet: how to start, and the way to type a code. */
export const None: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/Nothing connected yet/)).toBeVisible()
  },
}
