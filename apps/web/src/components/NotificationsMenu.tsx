import {
  ActionIcon,
  Divider,
  Group,
  Indicator,
  Modal,
  Popover,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core'
import { Fragment, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { notificationColor } from '../colors'
import { useIsMobile } from '../hooks/useIsMobile'
import { useNotices } from '../hooks/useNotices'
import { NotificationsIcon } from '../icons'
import type { Notice } from './notices'
import { useTranslation } from 'react-i18next'

/** One notice in the list: an icon, what it says, and what can be done about it. */
function NoticeItem({ notice }: { notice: Notice }) {
  return (
    <Group align="flex-start" wrap="nowrap" gap="sm">
      {notice.icon}
      <Stack gap={6} style={{ flex: 1, minWidth: 0 }}>
        <Text size="sm" fw={600}>
          {notice.title}
        </Text>
        <Text size="sm" component="div">
          {notice.body}
        </Text>
        <Group gap="xs">{notice.actions}</Group>
      </Stack>
    </Group>
  )
}

export type NotificationsMenuProps = {
  /** What is waiting, in the order to list it; `notices.tsx` builds each kind. */
  notices: Notice[]
}

/**
 * The header's bell: shown only while something is waiting (a new
 * version, a practice reminder, an announcement), with their count on it,
 * and the notices with their actions behind it, in a popover (a bottom
 * sheet on phones). It replaces banners above the page, which took the
 * page's space. Renders nothing when there is nothing to say;
 * `HeaderNotifications` wires it to the app. For a message about something
 * that just happened (a save that failed), use a toast (`lib/notify.ts`)
 * instead: those go away on their own.
 */
export function NotificationsMenu({ notices }: NotificationsMenuProps) {
  const { t } = useTranslation()
  const [opened, setOpened] = useState(false)
  const mobile = useIsMobile()
  const close = () => setOpened(false)

  // Following a link in a notice goes to another page: the list closes.
  const { pathname } = useLocation()
  const [openedOn, setOpenedOn] = useState(pathname)
  if (openedOn !== pathname) {
    setOpenedOn(pathname)
    setOpened(false)
  }

  if (notices.length === 0) return null
  const label = t('notifications.notificationsLength', 'Notifications ({{length}})', {
    length: notices.length,
  })
  const list = (
    <Stack gap="sm">
      {notices.map((notice, i) => (
        <Fragment key={notice.key}>
          {i > 0 ? <Divider /> : null}
          <NoticeItem notice={notice} />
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
          <Modal
            opened={opened}
            onClose={close}
            title={t('notifications.notifications', 'Notifications')}
          >
            {list}
          </Modal>
        </>
      ) : (
        <Popover opened={opened} onChange={setOpened} position="bottom-end" width={340}>
          <Tooltip label={t('notifications.notifications', 'Notifications')} disabled={opened}>
            <Popover.Target>{bell}</Popover.Target>
          </Tooltip>
          <Popover.Dropdown aria-label={t('notifications.notifications', 'Notifications')}>
            {list}
          </Popover.Dropdown>
        </Popover>
      )}
    </Indicator>
  )
}

/** The bell in the app's header, with everything `useNotices` gathers. */
export function HeaderNotifications() {
  return <NotificationsMenu notices={useNotices()} />
}
