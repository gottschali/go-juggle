import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { NotificationsMenu } from './NotificationsMenu'

const meta = {
  component: NotificationsMenu,
  tags: ['ai-generated'],
  args: {
    updateReady: false,
    onReload: fn(),
    onDismissUpdate: fn(),
    reminderStreak: null,
    onDismissReminder: fn(),
  },
} satisfies Meta<typeof NotificationsMenu>

export default meta
type Story = StoryObj<typeof meta>

/** A new version is downloaded: the one notice a signed-out visitor can get. Reload switches to it. */
export const UpdateReady: Story = {
  args: { updateReady: true },
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Notifications (1)' }))
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(await body.findByRole('button', { name: 'Reload' }))
    await expect(args.onReload).toHaveBeenCalled()
  },
}

/** Reminders on and nothing logged today, with a streak to keep: dismissable for the day. */
export const PracticeReminder: Story = {
  args: { reminderStreak: 3 },
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Notifications (1)' }))
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByText('Keep your 3-day streak going')).toBeVisible()
    await userEvent.click(body.getByRole('button', { name: 'Dismiss for today' }))
    await expect(args.onDismissReminder).toHaveBeenCalled()
  },
}

/** Both at once: the count on the bell says two, and the list shows each with its actions. */
export const Both: Story = {
  args: { updateReady: true, reminderStreak: 0 },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Notifications (2)' }))
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByText('Time to practice?')).toBeVisible()
    await expect(body.getByText('A new version of Go Juggle is ready')).toBeVisible()
  },
}

/** On a phone the notices open in a bottom sheet rather than a popover. */
export const OnAPhone: Story = {
  args: { updateReady: true, reminderStreak: 3 },
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Notifications (2)' }))
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByRole('dialog', { name: 'Notifications' })).toBeVisible()
  },
}

/** Nothing waiting: no bell at all, so the header stays as it was. */
export const NothingWaiting: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button')).not.toBeInTheDocument()
  },
}
