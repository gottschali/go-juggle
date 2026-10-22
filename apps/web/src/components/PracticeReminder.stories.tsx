import type { Meta, StoryObj } from '@storybook/react-vite'
import { http, HttpResponse } from 'msw'
import { expect } from 'storybook/test'
import { activity, signedIn } from '../../.storybook/msw-handlers'
import { PracticeReminder } from './PracticeReminder'

const meta = {
  component: PracticeReminder,
  tags: ['ai-generated'],
  beforeEach: ({ msw }) => {
    // Dismissing the banner stores today; start every story undismissed.
    localStorage.removeItem('practice-reminder-dismissed')
    msw.use(
      signedIn,
      http.get('/api/v1/stats/activity', () => HttpResponse.json(activity(false))),
    )
  },
} satisfies Meta<typeof PracticeReminder>

export default meta
type Story = StoryObj<typeof meta>

/** Reminders on and nothing logged today: a banner above every page, dismissable for the day. */
export const NotPracticedToday: Story = {
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByText('Keep your 3-day streak going')).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Dismiss for today' }))
    await expect(canvas.queryByText('Keep your 3-day streak going')).not.toBeInTheDocument()
  },
}

/** Something logged today: no reminder. */
export const PracticedToday: Story = {
  beforeEach: ({ msw }) => {
    msw.use(http.get('/api/v1/stats/activity', () => HttpResponse.json(activity(true))))
  },
}
