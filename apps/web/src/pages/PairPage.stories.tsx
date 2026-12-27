import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { http, signedIn, signedOut, watch } from '../../.storybook/msw-handlers'
import PairPage from './PairPage'

const waiting = http.get('/device-pairings/{code}', ({ response }) =>
  response(200).json({ name: watch.name }),
)

const meta = {
  component: PairPage,
  tags: ['ai-generated'],
  parameters: { layout: 'fullscreen', route: '/pair?user_code=BKRT-WQPM' },
  beforeEach({ msw }) {
    msw.use(signedIn, waiting)
  },
} satisfies Meta<typeof PairPage>

export default meta
type Story = StoryObj<typeof meta>

/** Opened by the watch: the code to compare, what the watch may do, and the answer. */
export const OpenedByWatch: Story = {
  beforeEach({ msw }) {
    msw.use(http.post('/device-pairings/{code}', ({ response }) => response(204).empty()))
  },
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByText('BKRT-WQPM')).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Connect' }))
    await expect(await canvas.findByText(/^Connected/)).toBeVisible()
  },
}

/** Opened from the settings: the code is typed. */
export const TypeTheCode: Story = {
  parameters: { route: '/pair' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(await canvas.findByLabelText('Code on your watch'), 'bkrt-wqpm')
    await userEvent.click(canvas.getByRole('button', { name: 'Continue' }))
    await expect(await canvas.findByText(/wants to connect/)).toBeVisible()
  },
}

/** The code is over ten minutes old, or mistyped: what to do about it. */
export const ExpiredCode: Story = {
  beforeEach({ msw }) {
    msw.use(
      http.get('/device-pairings/{code}', ({ response }) =>
        response.untyped(new Response(null, { status: 404 })),
      ),
    )
  },
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByText(/works for ten minutes/)).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Enter another code' }))
    await expect(await canvas.findByLabelText('Code on your watch')).toBeVisible()
  },
}

/** Signed out: a watch belongs to an account, a guest's too. */
export const SignedOut: Story = {
  beforeEach({ msw }) {
    msw.use(signedOut)
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('button', { name: 'Log in' })).toBeVisible()
  },
}
