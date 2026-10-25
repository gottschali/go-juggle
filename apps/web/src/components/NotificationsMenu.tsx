import {
  ActionIcon,
  Anchor,
  Button,
  Divider,
  Group,
  Indicator,
  Modal,
  Popover,
  Stack,
  Text,
  ThemeIcon,
  Tooltip,
} from '@mantine/core'
import { Fragment, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { infoColor, notificationColor, streakColor } from '../colors'
import { useIsMobile } from '../hooks/useIsMobile'
import { usePracticeReminder } from '../hooks/usePracticeReminder'
import { useUpdateReady } from '../hooks/useUpdateReady'
import { NotificationsIcon, ResetIcon, StreakIcon } from '../icons'
import { applyUpdate } from '../lib/appUpdate'

/** One notice in the list: an icon, what it says, and what can be done about it. */
function Notice({
  icon,
  title,
  children,
  actions,
}: {
  icon: ReactNode
  title: string
  children: ReactNode
  actions: ReactNode
}) {
  return (
    <Group align="flex-start" wrap="nowrap" gap="sm">
      {icon}
      <Stack gap={6} style={{ flex: 1 }}>
        <Text size="sm" fw={600}>
          {title}
        </Text>
        <Text size="sm" component="div">
          {children}
        </Text>
        <Group gap="xs">{actions}</Group>
      </Stack>
    </Group>
  )
}

export type NotificationsMenuProps = {
  /** A newer version is downloaded and waiting. */
  updateReady: boolean
  onReload: () => void
  onDismissUpdate: () => void
  /** The current streak while the practice reminder shows, else null. */
  reminderStreak: number | null
  onDismissReminder: () => void
}

/**
 * The header's bell: shown only while something is waiting (a new
 * version, a practice reminder), with their count on it, and the notices
 * with their actions behind it, in a popover (a bottom sheet on phones).
 * It replaces banners above the page, which took the page's space. Renders
 * nothing when there is nothing to say; `HeaderNotifications` wires it to
 * the app.
 */
export function NotificationsMenu({
  updateReady,
  onReload,
  onDismissUpdate,
  reminderStreak,
  onDismissReminder,
}: NotificationsMenuProps) {
  const [opened, setOpened] = useState(false)
  const mobile = useIsMobile()
  const close = () => setOpened(false)

  const notices: { key: string; node: ReactNode }[] = []
  if (updateReady)
    notices.push({
      key: 'update',
      node: (
        <Notice
          icon={
            <ThemeIcon variant="light" color={infoColor} radius="xl">
              <ResetIcon size={16} />
            </ThemeIcon>
          }
          title="A new version of Go Juggle is ready"
          actions={
            <>
              <Button size="xs" leftSection={<ResetIcon size={14} />} onClick={onReload}>
                Reload
              </Button>
              <Button size="xs" variant="default" onClick={onDismissUpdate}>
                Later
              </Button>
            </>
          }
        >
          Reload to switch to it. Anything unsaved on this page would be lost.
        </Notice>
      ),
    })
  if (reminderStreak !== null)
    notices.push({
      key: 'reminder',
      node: (
        <Notice
          icon={
            <ThemeIcon variant="light" color={streakColor} radius="xl">
              <StreakIcon size={16} weight="fill" />
            </ThemeIcon>
          }
          title={
            reminderStreak > 0
              ? `Keep your ${reminderStreak}-day streak going`
              : 'Time to practice?'
          }
          actions={
            <Button size="xs" variant="default" onClick={onDismissReminder}>
              Dismiss for today
            </Button>
          }
        >
          You haven&apos;t practiced yet today.{' '}
          {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- a router link (to, not href): Enter fires its click */}
          <Anchor component={Link} to="/apps/practice-log" size="sm" onClick={close}>
            Log a practice
          </Anchor>{' '}
          or count a run with the{' '}
          {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- a router link (to, not href): Enter fires its click */}
          <Anchor component={Link} to="/apps/audio" size="sm" onClick={close}>
            Audio Counter
          </Anchor>
          .
        </Notice>
      ),
    })

  if (notices.length === 0) return null
  const label = `Notifications (${notices.length})`
  const list = (
    <Stack gap="sm">
      {notices.map(({ key, node }, i) => (
        <Fragment key={key}>
          {i > 0 ? <Divider /> : null}
          {node}
        </Fragment>
      ))}
    </Stack>
  )
  const bell = (
    <ActionIcon aria-label={label} onClick={() => setOpened((o) => !o)}>
      <NotificationsIcon size={22} />
    </ActionIcon>
  )

  return (
    <Indicator inline label={notices.length} size={16} color={notificationColor} offset={4}>
      {mobile ? (
        <>
          {bell}
          <Modal opened={opened} onClose={close} title="Notifications">
            {list}
          </Modal>
        </>
      ) : (
        <Popover opened={opened} onChange={setOpened} position="bottom-end" width={340}>
          <Tooltip label="Notifications" disabled={opened}>
            <Popover.Target>{bell}</Popover.Target>
          </Tooltip>
          <Popover.Dropdown aria-label="Notifications">{list}</Popover.Dropdown>
        </Popover>
      )}
    </Indicator>
  )
}

/** The bell in the app's header, fed by the update watcher and the practice reminder. */
export function HeaderNotifications() {
  const update = useUpdateReady()
  const reminder = usePracticeReminder()
  return (
    <NotificationsMenu
      updateReady={update.ready}
      onReload={() => void applyUpdate()}
      onDismissUpdate={update.dismiss}
      reminderStreak={reminder.streak}
      onDismissReminder={reminder.dismiss}
    />
  )
}
