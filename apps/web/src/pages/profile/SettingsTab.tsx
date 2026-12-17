import {
  Button,
  Modal,
  Group,
  Loader,
  NumberInput,
  Paper,
  SegmentedControl,
  Stack,
  Switch,
  Text,
  Title,
  useMantineColorScheme,
} from '@mantine/core'
import { LogOutIcon, TourIcon } from '../../icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { logout } from '../../api/auth'
import { ReminderSettings } from '../../components/ReminderSettings'
import { usePushDevice } from '../../hooks/usePushDevice'
import { forgetSubscription } from '../../lib/push'
import { useOutboxEntries } from '../../hooks/useOutboxEntries'
import { practiceOutbox } from '../../lib/outbox/instance'
import { clearPersistedQueries } from '../../lib/persistedQueries'
import { settingsQueries, updateSettings } from '../../api/settings'
import type { Settings } from '../../api/types'
import { UpgradeForm } from '../../components/UpgradeForm'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import { AppVersionSettings } from '../../components/AppVersionSettings'
import { resetTourProgress } from '../../lib/tour'
import { dangerColor } from '../../colors'
import { errorMessage } from '../../api/auth'
import { ProfileSettings } from './ProfileSettings'
import { useTranslation } from 'react-i18next'

/** Settings, grouped by topic. */
export function SettingsTab() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const settingsQuery = useQuery(settingsQueries.current())
  const update = useMutation({
    mutationFn: updateSettings,
    // "Could not save" shows under the settings themselves.
    meta: { showsError: true },
    onSuccess: (settings) => queryClient.setQueryData(settingsQueries.current().queryKey, settings),
  })
  const { setColorScheme } = useMantineColorScheme()
  const meQuery = useCurrentUser()
  const pushDevice = usePushDevice()
  const settings = settingsQuery.data
  if (!settings) return <Loader />
  return (
    <Stack gap="md" maw={640}>
      <ProfileSettings />
      <Paper p="md" radius="md">
        <Stack gap="sm">
          <Title order={5}>{t('profile.appearance', 'Appearance')}</Title>
          <Stack gap={4}>
            <Text size="sm" fw={500}>
              {t('profile.colorScheme', 'Color scheme')}
            </Text>
            <SegmentedControl
              value={settings.colorScheme}
              onChange={(value) => {
                const colorScheme = value as Settings['colorScheme']
                // Optimistic, so ColorSchemeSync doesn't switch back while saving.
                queryClient.setQueryData(settingsQueries.current().queryKey, {
                  ...settings,
                  colorScheme,
                })
                setColorScheme(colorScheme)
                update.mutate({ colorScheme })
              }}
              data={[
                { value: 'auto', label: t('profile.system', 'System') },
                { value: 'light', label: t('profile.light', 'Light') },
                { value: 'dark', label: t('profile.dark', 'Dark') },
              ]}
              w={300}
            />
            <Text size="xs" c="dimmed">
              {t(
                'profile.systemFollowsYourDevicesLightOrDarkMode',
                "System follows your device's light or dark mode.",
              )}
            </Text>
          </Stack>
        </Stack>
      </Paper>
      <ReminderSettings
        device={pushDevice}
        settings={settings}
        saving={update.isPending}
        onChange={(patch) => update.mutate(patch)}
      />
      <Paper p="md" radius="md">
        <Stack gap="sm">
          <Title order={5}>{t('shared.practice', 'Practice')}</Title>
          <NumberInput
            label={t('profile.snoozeSuggestionsFor', 'Snooze suggestions for')}
            description={t(
              'profile.snoozingATrickInHaventPracticedInAWhile',
              'Snoozing a trick in "Haven\'t practiced in a while" hides it this many days.',
            )}
            rightSection={
              <Text size="xs" c="dimmed" pr="xs">
                {t('profile.days', 'days')}
              </Text>
            }
            rightSectionWidth={44}
            min={1}
            max={365}
            allowDecimal={false}
            defaultValue={settings.snoozeDays}
            onBlur={(e) => {
              const days = Number(e.currentTarget.value)
              if (
                Number.isInteger(days) &&
                days >= 1 &&
                days <= 365 &&
                days !== settings.snoozeDays
              )
                update.mutate({ snoozeDays: days })
            }}
            w={240}
          />
          {update.isError ? (
            <Text size="xs" c={dangerColor}>
              {t('shared.labelWithColon', '{{label}}:', {
                label: t('shared.couldNotSave', 'Could not save'),
              })}{' '}
              {errorMessage(update.error)}
            </Text>
          ) : null}
        </Stack>
      </Paper>
      <Paper p="md" radius="md">
        <Stack gap="sm">
          <Title order={5}>{t('shared.email', 'Email')}</Title>
          <Switch
            label={t('shared.emailMeAboutNews', 'Email me about news')}
            description={t(
              'shared.nowAndThenAboutNewFeaturesYourAddressIs',
              'Now and then, about new features. Your address is never shared with third parties.',
            )}
            checked={settings.newsEmails}
            disabled={update.isPending}
            onChange={(e) => update.mutate({ newsEmails: e.currentTarget.checked })}
          />
        </Stack>
      </Paper>
      <Paper p="md" radius="md">
        <Stack gap="sm" align="flex-start">
          <Title order={5}>{t('shared.guidedTour', 'Guided tour')}</Title>
          <Text size="sm" c="dimmed">
            {t(
              'profile.aWalkThroughThePracticeSideStepByStepAdd',
              'A walk through the practice side, step by step: add and copy tricks, find them, set a goal, put it on a list, and log your practice.',
            )}
          </Text>
          <Button
            size="xs"
            variant="light"
            leftSection={<TourIcon size={14} />}
            disabled={!settings.tourCompleted || update.isPending}
            onClick={() => {
              if (meQuery.data) resetTourProgress(meQuery.data.id)
              update.mutate({ tourCompleted: false })
            }}
          >
            {settings.tourCompleted
              ? t('profile.takeTheTourAgain', 'Take the tour again')
              : t('profile.theTourIsRunning', 'The tour is running')}
          </Button>
        </Stack>
      </Paper>
      <AppVersionSettings />
      <AccountSettings />
    </Stack>
  )
}

/** Who is signed in, and the way out. */
function AccountSettings() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const me = useCurrentUser().data
  const logoutMutation = useMutation({
    // This browser stops getting the account's notifications first.
    mutationFn: async () => {
      await forgetSubscription()
      await logout()
    },
    onSuccess: async () => {
      await clearPersistedQueries(queryClient)
    },
  })
  const unsent = useOutboxEntries()
  const [asking, setAsking] = useState(false)
  return (
    <Paper p="md" radius="md">
      <Stack gap="sm">
        <Title order={5}>{t('profile.account', 'Account')}</Title>
        {me?.isGuest ? (
          <Stack gap="xs">
            <Text size="sm">
              {t(
                'profile.youAreUsingAGuestAccountYourPracticeIs',
                'You are using a guest account. Your practice is only in this browser and not backed up.',
              )}
            </Text>
            <UpgradeForm />
          </Stack>
        ) : me ? (
          <Text size="sm">
            {t('profile.signedInAs', 'Signed in as')} <b>{me.username}</b> ({me.email})
          </Text>
        ) : null}
        <Group>
          <Button
            variant="light"
            color={dangerColor}
            leftSection={<LogOutIcon size={14} />}
            onClick={() =>
              me?.isGuest || unsent.length > 0 ? setAsking(true) : logoutMutation.mutate()
            }
            loading={logoutMutation.isPending}
          >
            {t('profile.logOut', 'Log out')}
          </Button>
        </Group>
      </Stack>
      <Modal
        opened={asking}
        onClose={() => setAsking(false)}
        title={
          me?.isGuest
            ? t('profile.logOutOfTheGuestAccount', 'Log out of the guest account?')
            : t('profile.logOutWithUnsyncedPractice', 'Log out with unsynced practice?')
        }
      >
        <Stack gap="sm">
          {me?.isGuest ? (
            <Text size="sm">
              {t(
                'profile.aGuestAccountIsKeptByThisBrowserAlone',
                'A guest account is kept by this browser alone. Logging out loses everything in it for good. Add an email above to keep it.',
              )}
            </Text>
          ) : (
            <Text size="sm">
              {t('shared.countWritesAreOnThisDeviceAndNotOnThe', {
                defaultValue_one:
                  '{{count}} write is on this device and not on the server yet. Keep them and they go out when you log in again, or discard them.',
                defaultValue_other:
                  '{{count}} writes are on this device and not on the server yet. Keep them and they go out when you log in again, or discard them.',
                count: unsent.length,
              })}
            </Text>
          )}
          <Group justify="flex-end">
            {me?.isGuest ? null : (
              <Button
                variant="subtle"
                color={dangerColor}
                onClick={async () => {
                  if (me) await practiceOutbox.discardUser(me.id)
                  setAsking(false)
                  logoutMutation.mutate()
                }}
              >
                {t('shared.discard', 'Discard')}
              </Button>
            )}
            <Button
              onClick={async () => {
                // A guest logging out loses its data for good, queued writes too.
                if (me?.isGuest) await practiceOutbox.discardUser(me.id)
                setAsking(false)
                logoutMutation.mutate()
              }}
            >
              {me?.isGuest
                ? t('profile.logOutAnyway', 'Log out anyway')
                : t('profile.keepForNextLogIn', 'Keep for next log in')}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Paper>
  )
}
