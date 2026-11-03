import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { settings } from '../../.storybook/msw-handlers'
import type { PushDevice } from '../hooks/usePushDevice'
import { ReminderSettings } from './ReminderSettings'

const device = (status: PushDevice['status'], testSent: number | null = null): PushDevice => ({
  status,
  pending: false,
  turnOn: fn(),
  turnOff: fn(),
  sendTest: fn(),
  testSent,
})

const notificationsOff = { ...settings, pushReminders: false, pushAnnouncements: false }

const meta = {
  component: ReminderSettings,
  tags: ['ai-generated'],
  args: {
    device: device('off'),
    settings: { ...settings, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
    saving: false,
    onChange: fn(),
  },
} satisfies Meta<typeof ReminderSettings>

export default meta
type Story = StoryObj<typeof meta>

/** Notifications on in this browser: a test shows how one arrives. */
export const On: Story = {
  args: { device: device('on') },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Send a test' }))
    await expect(args.device.sendTest).toHaveBeenCalled()
  },
}

/**
 * Notifications switched on for the account but not in this browser yet:
 * the alert says this one misses them, and its button asks the browser
 * for permission and subscribes.
 */
export const Off: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByText(/Your other browsers/)).toBeInTheDocument()
    await userEvent.click(canvas.getByRole('button', { name: 'Turn on in this browser' }))
    await expect(args.device.turnOn).toHaveBeenCalled()
  },
}

/** A new account: nothing pushed anywhere yet, so the alert only offers to turn it on here. */
export const OffNothingSwitchedOn: Story = {
  args: { settings: notificationsOff },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText(/Your other browsers/)).not.toBeInTheDocument()
  },
}

/**
 * The user said no to the browser's prompt while notifications are on for
 * the account: a warning, since only the browser's site settings can undo it.
 */
export const Blocked: Story = {
  args: { device: device('blocked') },
}

/** On an iPhone in Safari: only the app added to the Home Screen can get notifications. */
export const InstallFirst: Story = {
  args: { device: device('install-first') },
}

/** After a test: how many of the user's browsers it went to, and what to check if none showed it. */
export const TestSent: Story = {
  args: { device: device('on', 2) },
}

/** Changing a notification setting sends the browser's time zone along, which the server reminds by. */
export const ChangingTheHour: Story = {
  args: { device: device('on') },
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('combobox', { name: 'At' }))
    const body = canvasElement.ownerDocument.body
    await userEvent.click(await within(body).findByRole('option', { name: '07:00' }))
    await expect(args.onChange).toHaveBeenCalledWith({
      reminderHour: 7,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    })
  },
}

/** Daily notification off: no hour to pick. */
export const DailyNotificationOff: Story = {
  args: { device: device('on'), settings: { ...settings, pushReminders: false } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('combobox', { name: 'At' })).toBeDisabled()
  },
}

/** A server that cannot push: the card holds only the practice reminder, in the app. */
export const WithoutPush: Story = {
  args: { device: device('unavailable') },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.queryByText('This browser')).not.toBeInTheDocument()
    await userEvent.click(canvas.getByRole('switch', { name: /Practice reminders/ }))
    await expect(args.onChange).toHaveBeenCalledWith({ practiceReminders: false })
  },
}
