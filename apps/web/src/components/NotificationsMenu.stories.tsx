import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { exampleAnnouncement } from '../../.storybook/msw-handlers'
import { NotificationsMenu } from './NotificationsMenu'
import { announcementNotice, practiceReminderNotice, updateNotice } from './notices'

const onReload = fn()
const onDismiss = fn()

const meta = {
  component: NotificationsMenu,
  tags: ['ai-generated'],
  args: { notices: [] },
} satisfies Meta<typeof NotificationsMenu>

export default meta
type Story = StoryObj<typeof meta>

/**
 * A new version is downloaded: the one notice a signed-out visitor can always
 * get. Reload switches to it, and shows it is under way until the page goes.
 */
export const UpdateReady: Story = {
  args: { notices: [updateNotice({ onReload, onDismiss })] },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Notifications (1)' }))
    const body = within(canvasElement.ownerDocument.body)
    const reload = await body.findByRole('button', { name: 'Reload' })
    await userEvent.click(reload)
    await expect(onReload).toHaveBeenCalledTimes(1)
    await expect(reload).toHaveAttribute('data-loading')
  },
}

/** Reminders on and nothing logged today, with a streak to keep: dismissable for the day. */
export const PracticeReminder: Story = {
  args: { notices: [practiceReminderNotice({ streak: 3, onDismiss })] },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Notifications (1)' }))
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByText('Keep your 3-day streak going')).toBeVisible()
    await userEvent.click(body.getByRole('button', { name: 'Dismiss for today' }))
    await expect(onDismiss).toHaveBeenCalled()
  },
}

/** An admin's announcement, with a link to read more: dismissing it hides it for good. */
export const Announcement: Story = {
  args: { notices: [announcementNotice(exampleAnnouncement, onDismiss)] },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Notifications (1)' }))
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByText(exampleAnnouncement.title)).toBeVisible()
    await expect(body.getByRole('link', { name: 'Read more' })).toHaveAttribute(
      'href',
      exampleAnnouncement.link,
    )
    await userEvent.click(body.getByRole('button', { name: 'Dismiss' }))
    await expect(onDismiss).toHaveBeenCalledWith(exampleAnnouncement.id)
  },
}

/** Several at once: the count on the bell says how many, and the list shows each with its actions. */
export const Several: Story = {
  args: {
    notices: [
      updateNotice({ onReload, onDismiss }),
      practiceReminderNotice({ streak: 0, onDismiss }),
      announcementNotice(exampleAnnouncement, onDismiss),
    ],
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Notifications (3)' }))
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByText('Time to practice?')).toBeVisible()
    await expect(body.getByText('A new version of Go Juggle is ready')).toBeVisible()
  },
}

/** On a phone the notices open in a bottom sheet rather than a popover. */
export const OnAPhone: Story = {
  args: {
    notices: [
      updateNotice({ onReload, onDismiss }),
      practiceReminderNotice({ streak: 3, onDismiss }),
    ],
  },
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
