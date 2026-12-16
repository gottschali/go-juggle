import { Button, Indicator, Modal, Popover, Stack, Text } from '@mantine/core'
import { useDisclosure, useLocalStorage } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { statsQueries } from '../api/stats'
import type { User } from '../api/types'
import { GuestIcon } from '../icons'
import { reminderDue } from '../lib/guestReminder'
import { MergeGuestForm } from './MergeGuestForm'
import { UpgradeForm } from './UpgradeForm'
import { useTranslation } from 'react-i18next'

/**
 * A guest's quiet marker in the header: their practice is only in this
 * browser and not backed up (ADR 0004). A dot says the reminder is due (after
 * the 10th log and after a week); the panel offers to keep the practice by
 * adding an email. Shows nothing for a signed-in account. Use `UpgradeForm`
 * for the form itself.
 */
export function GuestMarker({ user }: { user: User }) {
  const { t } = useTranslation()
  const [opened, { open, close }] = useDisclosure(false)
  const [panel, setPanel] = useState(false)
  const [loggingIn, { open: openLogin, close: closeLogin }] = useDisclosure(false)
  const summary = useQuery({ ...statsQueries.summary(), enabled: user.isGuest })
  const [dismissedAt, setDismissedAt] = useLocalStorage<number | null>({
    key: 'gojuggle.guestReminderDismissedAt',
    defaultValue: null,
  })
  if (!user.isGuest) return null
  const due = reminderDue(user.createdAt, summary.data?.totalLogs ?? 0, dismissedAt)

  return (
    <>
      <Indicator disabled={!due} size={8} offset={4}>
        <Popover width={300} position="bottom-end" opened={panel} onChange={setPanel}>
          <Popover.Target>
            <Button
              variant="light"
              size="compact-sm"
              leftSection={<GuestIcon size={16} />}
              aria-label={
                due
                  ? t(
                      'account.guestOnlyInThisBrowserAddAnEmailToKeep',
                      'Guest: only in this browser. Add an email to keep your practice',
                    )
                  : t('account.guestOnlyInThisBrowser', 'Guest: only in this browser')
              }
              onClick={() => {
                setDismissedAt(Date.now())
                // A controlled popover's target does not toggle it by itself.
                setPanel((o) => !o)
              }}
            >
              <Text component="span" size="xs" visibleFrom="sm">
                {t('shared.guest', 'Guest')}
              </Text>
            </Button>
          </Popover.Target>
          <Popover.Dropdown aria-label={t('account.guestAccount', 'Guest account')}>
            <Stack gap="xs">
              <Text size="sm">
                {t(
                  'account.yourPracticeIsOnlyInThisBrowserAndNot',
                  "Your practice is only in this browser and not backed up. Clearing the site's data loses it, and a guest unused for 180 days is deleted.",
                )}
              </Text>
              <Button
                size="xs"
                onClick={() => {
                  setPanel(false)
                  open()
                }}
              >
                {t('account.keepYourPracticeAddAnEmail', 'Keep your practice: add an email')}
              </Button>
              <Button
                size="xs"
                variant="subtle"
                onClick={() => {
                  setPanel(false)
                  openLogin()
                }}
              >
                {t('account.iAlreadyHaveAnAccount', 'I already have an account')}
              </Button>
            </Stack>
          </Popover.Dropdown>
        </Popover>
      </Indicator>
      <Modal
        opened={opened}
        onClose={close}
        title={t('account.keepYourPractice', 'Keep your practice')}
      >
        <UpgradeForm onDone={close} />
      </Modal>
      <Modal opened={loggingIn} onClose={closeLogin} title={t('shared.logIn', 'Log in')}>
        <MergeGuestForm onDone={closeLogin} />
      </Modal>
    </>
  )
}
