import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { settings } from '../../.storybook/msw-handlers'
import type { PushDevice } from '../hooks/usePushDevice'
import { PushSettings } from './PushSettings'

const device = (status: PushDevice['status'], testSent: number | null = null): PushDevice => ({
  status,
  pending: false,
  turnOn: fn(),
  turnOff: fn(),
  sendTest: fn(),
  testSent,
})

const meta = {
  component: PushSettings,
  tags: ['ai-generated'],
  args: {
    device: device('off'),
    settings: { ...settings, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
    saving: false,
    onChange: fn(),
  },
} satisfies Meta<typeof PushSettings>

export default meta
type Story = StoryObj<typeof meta>

/** Not on in this browser yet: the button asks the browser for permission and subscribes. */
export const Off: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Turn on in this browser' }))
    await expect(args.device.turnOn).toHaveBeenCalled()
  },
}

/** On in this browser: a test shows how a notification arrives. */
export const On: Story = {
  args: { device: device('on') },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Send a test' }))
    await expect(args.device.sendTest).toHaveBeenCalled()
  },
}

/** After a test: how many of the user's browsers it went to, and what to check if none showed it. */
export const TestSent: Story = {
  args: { device: device('on', 2) },
}

/** Changing a setting sends the browser's time zone along, which the server reminds by. */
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

/** Daily reminder off: no hour to pick. */
export const RemindersOff: Story = {
  args: { device: device('on'), settings: { ...settings, pushReminders: false } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('combobox', { name: 'At' })).toBeDisabled()
  },
}

/** On an iPhone in Safari: only the app added to the Home Screen can get notifications. */
export const InstallFirst: Story = {
  args: { device: device('install-first') },
}

/** The user said no to the browser's prompt: only the browser's site settings can undo it. */
export const Blocked: Story = {
  args: { device: device('blocked') },
}
