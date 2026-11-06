import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import { http, signedInAdmin } from '../../.storybook/msw-handlers'
import { AdminAnnouncements } from './AdminAnnouncements'

const meta = {
  component: AdminAnnouncements,
  tags: ['ai-generated'],
  beforeEach: ({ msw }) => {
    msw.use(signedInAdmin)
  },
} satisfies Meta<typeof AdminAnnouncements>

export default meta
type Story = StoryObj<typeof meta>

/** The admin page's section: the form to write one, and every announcement by when it shows. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Planned downtime on Sunday')).toBeVisible()
    await expect(canvas.getByText('Scheduled')).toBeVisible()
    await expect(canvas.getByText('Live')).toBeVisible()
    await expect(canvas.getByText('Expired')).toBeVisible()
  },
}

/** A publish time in the form makes the announcement scheduled: the button says so. */
export const Scheduling: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Title' }), 'Downtime')
    await userEvent.type(canvas.getByLabelText('Publish at'), '2099-01-01T08:00')
    await expect(canvas.getByRole('button', { name: 'Schedule' })).toBeEnabled()
  },
}

/** The server refuses the announcement: the reason shows beside the form, which keeps what was typed. */
export const Refused: Story = {
  beforeEach: ({ msw }) => {
    msw.use(
      http.post('/admin/announcements', ({ response }) =>
        response('default').json(
          {
            type: 'about:blank',
            detail: 'invalid announcement: the link is neither a path in the app nor a URL',
          },
          { status: 422 },
        ),
      ),
    )
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Title' }), 'New')
    await userEvent.type(canvas.getByRole('textbox', { name: /Link/ }), 'changelog')
    await userEvent.click(canvas.getByRole('button', { name: 'Announce' }))
    const alert = await canvas.findByRole('alert')
    await expect(within(alert).getByText(/neither a path in the app/)).toBeVisible()
    await expect(canvas.getByRole('textbox', { name: 'Title' })).toHaveValue('New')
  },
}
