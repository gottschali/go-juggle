import { Button, Group, Paper, Select, Stack, Switch, Text, Title } from '@mantine/core'
import type { Settings } from '../api/types'
import type { PushDevice } from '../hooks/usePushDevice'
import { DoneIcon, NotificationsIcon } from '../icons'
import { browserTimeZone } from '../lib/push'

const hours = Array.from({ length: 24 }, (_, h) => ({
  value: String(h),
  label: `${String(h).padStart(2, '0')}:00`,
}))

/** What this browser can do about notifications, and the button to change it. */
function ThisDevice({ device }: { device: PushDevice }) {
  switch (device.status) {
    case 'checking':
      return null
    case 'unsupported':
      return (
        <Text size="sm" c="dimmed">
          This browser can&apos;t receive notifications.
        </Text>
      )
    case 'install-first':
      return (
        <Text size="sm" c="dimmed">
          On an iPhone or iPad, add Go Juggle to your Home Screen first (Share, then Add to Home
          Screen), open it from there, and turn notifications on on this page.
        </Text>
      )
    case 'blocked':
      return (
        <Text size="sm" c="dimmed">
          Notifications are blocked for Go Juggle in this browser. Allow them in the browser&apos;s
          site settings, then reload this page.
        </Text>
      )
    case 'off':
      return (
        <Group gap="sm">
          <Button
            size="xs"
            leftSection={<NotificationsIcon size={14} />}
            onClick={device.turnOn}
            loading={device.pending}
          >
            Turn on in this browser
          </Button>
          <Text size="xs" c="dimmed">
            Your browser asks for permission first.
          </Text>
        </Group>
      )
    case 'on':
      return (
        <Stack gap={6}>
          <Group gap="xs">
            <Text size="sm">
              <DoneIcon size={14} /> On in this browser.
            </Text>
            <Button
              size="compact-xs"
              variant="default"
              onClick={device.sendTest}
              disabled={device.pending}
            >
              Send a test
            </Button>
            <Button
              size="compact-xs"
              variant="subtle"
              onClick={device.turnOff}
              disabled={device.pending}
            >
              Turn off
            </Button>
          </Group>
          {device.testSent !== null ? (
            <Text size="xs" c="dimmed" role="status">
              {device.testSent === 1
                ? 'Sent to 1 browser.'
                : `Sent to ${device.testSent} browsers.`}{' '}
              Nothing arrived? Check that the system lets this browser show notifications.
            </Text>
          ) : null}
        </Stack>
      )
    case 'unavailable':
      return null
  }
}

/**
 * The profile's notifications settings (#224): turning web push on in this
 * browser, and what the server pushes to every browser it is on in (the
 * daily reminder, announcements). Renders nothing when the server cannot
 * push. The in-app reminder and the header's bell are the Practice
 * section's practice reminders, not this.
 */
export function PushSettings({
  device,
  settings,
  saving,
  onChange,
}: {
  /** This browser's state, from `usePushDevice`. */
  device: PushDevice
  settings: Settings
  saving: boolean
  onChange: (patch: Partial<Settings>) => void
}) {
  if (device.status === 'unavailable') return null
  // The server reminds by the browser's clock, so each change sends it.
  const change = (patch: Partial<Settings>) => onChange({ ...patch, timeZone: browserTimeZone() })
  return (
    <Paper p="md" radius="md">
      <Stack gap="sm">
        <Title order={5}>Notifications</Title>
        <Text size="sm" c="dimmed">
          Go Juggle can notify you even while it is closed, in each browser you turn this on in.
        </Text>
        <ThisDevice device={device} />
        <Group align="flex-end" gap="md">
          <Switch
            label="Daily reminder"
            description="When tricks fall due for review, or, with practice reminders on, on a day you haven't practiced yet. At most once a day."
            checked={settings.pushReminders}
            disabled={saving}
            onChange={(e) => change({ pushReminders: e.currentTarget.checked })}
            style={{ flex: '1 1 260px' }}
          />
          <Select
            label="At"
            data={hours}
            value={String(settings.reminderHour)}
            onChange={(value) => {
              if (value !== null) change({ reminderHour: Number(value) })
            }}
            allowDeselect={false}
            disabled={saving || !settings.pushReminders}
            w={100}
          />
        </Group>
        <Switch
          label="Announcements"
          description="News about Go Juggle, like a new feature or planned downtime."
          checked={settings.pushAnnouncements}
          disabled={saving}
          onChange={(e) => change({ pushAnnouncements: e.currentTarget.checked })}
        />
        {settings.pushReminders && settings.timeZone !== browserTimeZone() ? (
          <Text size="xs" c="dimmed">
            Reminders come by {settings.timeZone} time. Change a setting here to use this
            browser&apos;s time zone ({browserTimeZone()}).
          </Text>
        ) : null}
      </Stack>
    </Paper>
  )
}
