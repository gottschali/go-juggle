import {
  Alert,
  Button,
  Divider,
  Group,
  Paper,
  Select,
  Stack,
  Switch,
  Text,
  Title,
  type MantineColor,
} from '@mantine/core'
import type { Settings } from '../api/types'
import { achievedColor, infoColor, neutralColor, warningColor } from '../colors'
import type { PushDevice, PushStatus } from '../hooks/usePushDevice'
import { NoticeIcon, NotificationsIcon, WarningIcon } from '../icons'
import { browserTimeZone } from '../lib/push'
import { StatusMark } from './StatusMark'

const hours = Array.from({ length: 24 }, (_, h) => ({
  value: String(h),
  label: `${String(h).padStart(2, '0')}:00`,
}))

/** The status after "This browser", for the states that have one. */
const statusMarks: Partial<Record<PushStatus, { label: string; color: MantineColor }>> = {
  on: { label: 'On', color: achievedColor },
  off: { label: 'Off', color: neutralColor },
  blocked: { label: 'Blocked', color: warningColor },
  'install-first': { label: 'Needs the Home Screen app', color: infoColor },
  unsupported: { label: 'Not supported', color: neutralColor },
}

/**
 * Where this browser stands on notifications, and what to do about it.
 * `wanted` says the account has a notification switched on, which this
 * browser then misses.
 */
function ThisBrowser({ device, wanted }: { device: PushDevice; wanted: boolean }) {
  const mark = statusMarks[device.status]
  if (!mark) return null
  // The switches below are the account's: other browsers still get what
  // they turn on, so say so where this one does not.
  const elsewhere = wanted ? ' Your other browsers with notifications on still get them.' : ''
  return (
    <Stack gap="xs">
      <Group gap="xs">
        <Text size="sm" fw={500}>
          This browser
        </Text>
        <StatusMark color={mark.color}>{mark.label}</StatusMark>
        {device.status === 'on' ? (
          <>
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
          </>
        ) : null}
      </Group>
      {device.status === 'off' ? (
        <Alert
          color={infoColor}
          icon={<NoticeIcon />}
          title="Notifications are off in this browser"
        >
          <Stack gap="xs" align="flex-start">
            <Text size="sm">
              Turn them on to get the notifications below in this browser.{elsewhere} Your browser
              asks for permission first.
            </Text>
            <Button
              size="xs"
              leftSection={<NotificationsIcon size={14} />}
              onClick={device.turnOn}
              loading={device.pending}
            >
              Turn on in this browser
            </Button>
          </Stack>
        </Alert>
      ) : null}
      {device.status === 'blocked' ? (
        <Alert color={warningColor} icon={<WarningIcon />} title="Notifications are blocked">
          Notifications are blocked for Go Juggle in this browser. Allow them in the browser&apos;s
          site settings, then reload this page.{elsewhere}
        </Alert>
      ) : null}
      {device.status === 'install-first' ? (
        <Alert color={infoColor} icon={<NoticeIcon />} title="Add Go Juggle to your Home Screen">
          On an iPhone or iPad, only the app on the Home Screen gets notifications: tap Share, then
          Add to Home Screen, open it from there and turn notifications on on this page.
          {elsewhere}
        </Alert>
      ) : null}
      {device.status === 'on' && device.testSent !== null ? (
        <Text size="xs" c="dimmed" role="status">
          {device.testSent === 1 ? 'Sent to 1 browser.' : `Sent to ${device.testSent} browsers.`}{' '}
          Nothing arrived? Check that the system lets this browser show notifications.
        </Text>
      ) : null}
    </Stack>
  )
}

/**
 * The profile's reminders and notifications, in one card: the practice
 * reminder in the app (#104), and what the server pushes (#224) to each
 * browser notifications are on in (the daily notification,
 * announcements), with this browser's own state and the button to turn
 * it on. Without push on the server, only the practice reminder shows.
 */
export function ReminderSettings({
  device,
  settings,
  saving,
  onChange,
}: {
  /** This browser's push state, from `usePushDevice`. */
  device: PushDevice
  settings: Settings
  saving: boolean
  onChange: (patch: Partial<Settings>) => void
}) {
  const push = device.status !== 'unavailable'
  // The server reminds by the browser's clock, so each push change sends it.
  const changePush = (patch: Partial<Settings>) =>
    onChange({ ...patch, timeZone: browserTimeZone() })
  return (
    <Paper p="md" radius="md">
      <Stack gap="sm">
        <Title order={5}>{push ? 'Reminders and notifications' : 'Reminders'}</Title>
        <Switch
          label="Practice reminders"
          description="On days you haven't practiced yet, a reminder in the app and a badge on the installed app's icon, so your streak doesn't slip."
          checked={settings.practiceReminders}
          disabled={saving}
          onChange={(e) => onChange({ practiceReminders: e.currentTarget.checked })}
        />
        {push ? (
          <>
            <Divider />
            <Text size="sm" c="dimmed">
              Notifications reach you even while Go Juggle is closed, in each browser you turn them
              on in.
            </Text>
            <ThisBrowser
              device={device}
              wanted={settings.pushReminders || settings.pushAnnouncements}
            />
            <Group align="flex-end" gap="md">
              <Switch
                label="Daily notification"
                description="When tricks fall due for review, or, with practice reminders on, on a day you haven't practiced yet. At most once a day."
                checked={settings.pushReminders}
                disabled={saving}
                onChange={(e) => changePush({ pushReminders: e.currentTarget.checked })}
                style={{ flex: '1 1 260px' }}
              />
              <Select
                label="At"
                data={hours}
                value={String(settings.reminderHour)}
                onChange={(value) => {
                  if (value !== null) changePush({ reminderHour: Number(value) })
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
              onChange={(e) => changePush({ pushAnnouncements: e.currentTarget.checked })}
            />
            {settings.pushReminders && settings.timeZone !== browserTimeZone() ? (
              <Text size="xs" c="dimmed">
                Notifications come by {settings.timeZone} time. Change a setting here to use this
                browser&apos;s time zone ({browserTimeZone()}).
              </Text>
            ) : null}
          </>
        ) : null}
      </Stack>
    </Paper>
  )
}
