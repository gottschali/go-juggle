import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { exampleAnnouncement } from '../../.storybook/msw-handlers'
import { NotificationsMenu } from './NotificationsMenu'
import {
  announcementNotice,
  blogPostNotice,
  installNotice,
  practiceReminderNotice,
  updateNotice,
} from './notices'

const onReload = fn()
const onDismiss = fn()
const onInstall = fn()
const onWindowsInstall = fn()
const onAlreadyInstalled = fn()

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

/** A new blog post that asked to be announced: Read opens it, and either button dismisses it. */
export const BlogPost: Story = {
  args: {
    notices: [
      blogPostNotice(
        {
          slug: 'welcome',
          title: 'Welcome to the blog',
          summary: 'What this blog is for.',
          published: '2026-11-21',
          authors: ['gottschali'],
          tags: [],
          pinned: false,
          termIcons: false,
          visibility: 'public',
          notify: 'Go Juggle has a blog now, for explanations, trivia and news.',
          related: [],
          readingMinutes: 1,
        },
        onDismiss,
      ),
    ],
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Notifications (1)' }))
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByText('Welcome to the blog')).toBeVisible()
    await expect(body.getByRole('link', { name: 'Read' })).toHaveAttribute('href', '/blog/welcome')
    await userEvent.click(body.getByRole('button', { name: 'Dismiss' }))
    await expect(onDismiss).toHaveBeenCalledWith('welcome')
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

/** On Android the install action opens the browser's prompt from the notification sheet. */
export const InstallApp: Story = {
  args: { notices: [installNotice({ onInstall, onInstalled: onAlreadyInstalled, onDismiss })] },
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Notifications (1)' }))
    const body = within(canvasElement.ownerDocument.body)
    const install = await body.findByRole('button', { name: /^Install$/ })
    await expect(install).toBeVisible()
    await userEvent.click(install)
    await expect(onInstall).toHaveBeenCalledTimes(1)
  },
}

/** On Windows the notification opens the browser's installer and points to the Start menu. */
export const InstallOnWindows: Story = {
  args: {
    notices: [
      installNotice({
        windows: true,
        onInstall: onWindowsInstall,
        onInstalled: onAlreadyInstalled,
        onDismiss,
      }),
    ],
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Notifications (1)' }))
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByText('Open Go Juggle from the Windows Start menu.')).toBeVisible()
    await userEvent.click(body.getByRole('button', { name: /^Install$/ }))
    await expect(onWindowsInstall).toHaveBeenCalledTimes(1)
  },
}

/** On iPhone and iPad the notice links to the manual steps and can be switched off for this browser. */
export const InstallFromHomeScreen: Story = {
  args: { notices: [installNotice({ onInstalled: onAlreadyInstalled, onDismiss })] },
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Notifications (1)' }))
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByRole('link', { name: 'How to install' })).toHaveAttribute(
      'href',
      '/help/install',
    )
    await userEvent.click(body.getByRole('button', { name: 'Already installed' }))
    await expect(onAlreadyInstalled).toHaveBeenCalledTimes(1)
  },
}

/** Nothing waiting: no bell at all, so the header stays as it was. */
export const NothingWaiting: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button')).not.toBeInTheDocument()
  },
}
