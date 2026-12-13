import type { Meta, StoryObj } from '@storybook/react-vite'
import { delay } from 'msw'
import { expect } from 'storybook/test'
import { http, signedIn, signedInUser } from '../../.storybook/msw-handlers'
import { FeedbackForm } from './FeedbackForm'

const meta = {
  component: FeedbackForm,
  tags: ['ai-generated'],
} satisfies Meta<typeof FeedbackForm>

export default meta
type Story = StoryObj<typeof meta>

/** A visitor without an account: the address is optional, and sending says thanks. */
export const SignedOut: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByLabelText(/Your feedback/), 'Please add a siteswap quiz')
    await userEvent.type(canvas.getByLabelText('Your email'), 'visitor@example.com')
    await userEvent.click(canvas.getByRole('button', { name: 'Send feedback' }))
    await expect(await canvas.findByText("Thanks, it's on its way")).toBeVisible()
  },
}

/** Signed in: no address to fill in, the account is attached. */
export const SignedIn: Story = {
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/Sent with your account/)).toBeVisible()
    await expect(canvas.queryByLabelText('Your email')).toBeNull()
  },
}

/** The reply address stays hidden until the app knows whether the visitor has an account. */
export const CheckingSession: Story = {
  beforeEach: ({ msw }) => {
    msw.use(
      http.get('/auth/me', async ({ response }) => {
        await delay(400)
        return response(200).json(signedInUser)
      }),
    )
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('textbox', { name: /your feedback/i })).toBeVisible()
    await expect(canvas.queryByLabelText('Your email')).toBeNull()
    await expect(await canvas.findByText(/Sent with your account/)).toBeVisible()
  },
}

/** Sending nothing: the message is asked for before anything goes out. */
export const Empty: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Send feedback' }))
    await expect(await canvas.findByText('Write a message')).toBeVisible()
  },
}

/** The server refused it: the reason, and the message stays to try again. */
export const NotSent: Story = {
  beforeEach: ({ msw }) => {
    msw.use(
      http.post('/feedback', ({ response }) =>
        response(422).json({
          type: 'about:blank',
          title: 'Unprocessable Entity',
          detail: 'invalid feedback: the message is empty',
        }),
      ),
    )
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByLabelText(/Your feedback/), 'hello')
    await userEvent.click(canvas.getByRole('button', { name: 'Send feedback' }))
    await expect(await canvas.findByText('Not sent')).toBeVisible()
    await expect(canvas.getByLabelText(/Your feedback/)).toHaveValue('hello')
  },
}
