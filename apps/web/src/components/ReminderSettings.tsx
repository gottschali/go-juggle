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
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'

const hours = Array.from({ length: 24 }, (_, h) => ({
  value: String(h),
  label: `${String(h).padStart(2, '0')}:00`,
}))

/** The status after "This browser", for the states that have one. */
const statusMarks: Partial<Record<PushStatus, { label: string; color: MantineColor }>> = {
  on: {
    get label() {
      return i18next.t('settings.on')
    },
    color: achievedColor,
  },
  off: {
    get label() {
      return i18next.t('settings.off')
    },
    color: neutralColor,
  },
  blocked: {
    get label() {
      return i18next.t('settings.blocked')
    },
    color: warningColor,
  },
  'install-first': {
    get label() {
      return i18next.t('settings.needsHomeScreen')
    },
    color: infoColor,
  },
  unsupported: {
    get label() {
      return i18next.t('common.notSupported')
    },
    color: neutralColor,
  },
}

/**
 * Where this browser stands on notifications, and what to do about it.
 * `wanted` says the account has a notification switched on, which this
 * browser then misses.
 */
function ThisBrowser({ device, wanted }: { device: PushDevice; wanted: boolean }) {
  const { t } = useTranslation()
  const mark = statusMarks[device.status]
  if (!mark) return null
  // The switches below are the account's: other browsers still get what
  // they turn on, so say so where this one does not.
  const elsewhere = wanted ? ` ${t('settings.otherBrowsersNotifications')}` : ''
  return (
    <Stack gap="xs">
      <Group gap="xs">
        <Text size="sm" fw={500}>
          {t('settings.browser')}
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
              {t('settings.sendTest')}
            </Button>
            <Button
              size="compact-xs"
              variant="subtle"
              onClick={device.turnOff}
              disabled={device.pending}
            >
              {t('settings.turnOff')}
            </Button>
          </>
        ) : null}
      </Group>
      {device.status === 'off' ? (
        <Alert
          color={infoColor}
          icon={<NoticeIcon />}
          title={t('settings.notificationsOffBrowser')}
        >
          <Stack gap="xs" align="flex-start">
            <Text size="sm">{t('settings.turnThemGet', { elsewhere })}</Text>
            <Button
              size="xs"
              leftSection={<NotificationsIcon size={14} />}
              onClick={device.turnOn}
              loading={device.pending}
            >
              {t('settings.turnBrowser')}
            </Button>
          </Stack>
        </Alert>
      ) : null}
      {device.status === 'blocked' ? (
        <Alert
          color={warningColor}
          icon={<WarningIcon />}
          title={t('settings.notificationsBlocked')}
        >
          {t('settings.notificationsBlockedGo', { elsewhere })}
        </Alert>
      ) : null}
      {device.status === 'install-first' ? (
        <Alert color={infoColor} icon={<NoticeIcon />} title={t('settings.addGoJuggle')}>
          {t('settings.iPhoneIPadApp', { elsewhere })}
        </Alert>
      ) : null}
      {device.status === 'on' && device.testSent !== null ? (
        <Text size="xs" c="dimmed" role="status">
          {t('settings.sentCountBrowsers', { count: device.testSent })}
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
  const { t } = useTranslation()
  const push = device.status !== 'unavailable'
  // The server reminds by the browser's clock, so each push change sends it.
  const changePush = (patch: Partial<Settings>) =>
    onChange({ ...patch, timeZone: browserTimeZone() })
  return (
    <Paper p="md" radius="md">
      <Stack gap="sm">
        <Title order={5}>
          {push ? t('settings.remindersNotifications') : t('settings.reminders')}
        </Title>
        <Switch
          label={t('settings.practiceReminders')}
          description={t('settings.daysHaventPracticed')}
          checked={settings.practiceReminders}
          disabled={saving}
          onChange={(e) => onChange({ practiceReminders: e.currentTarget.checked })}
        />
        {push ? (
          <>
            <Divider />
            <Text size="sm" c="dimmed">
              {t('settings.notificationsReachEven')}
            </Text>
            <ThisBrowser
              device={device}
              wanted={settings.pushReminders || settings.pushAnnouncements}
            />
            <Group align="flex-end" gap="md">
              <Switch
                label={t('settings.dailyNotification')}
                description={t('settings.whenTricksFall')}
                checked={settings.pushReminders}
                disabled={saving}
                onChange={(e) => changePush({ pushReminders: e.currentTarget.checked })}
                style={{ flex: '1 1 260px' }}
              />
              <Select
                label={t('settings.at')}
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
              label={t('common.announcements')}
              description={t('settings.newsGoJuggle')}
              checked={settings.pushAnnouncements}
              disabled={saving}
              onChange={(e) => changePush({ pushAnnouncements: e.currentTarget.checked })}
            />
            {settings.pushReminders && settings.timeZone !== browserTimeZone() ? (
              <Text size="xs" c="dimmed">
                {t('settings.notificationsComeTimeZone', {
                  timeZone: settings.timeZone,
                  browserTimeZone: browserTimeZone(),
                })}
              </Text>
            ) : null}
          </>
        ) : null}
      </Stack>
    </Paper>
  )
}
