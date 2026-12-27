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
import { DeleteConfirmModal } from '../../components/DeleteConfirmModal'
import { clearClips, clipQueries } from '../../lib/localClips'
import { LogOutIcon, TourIcon } from '../../icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { logout, logoutEverywhere } from '../../api/auth'
import { ReminderSettings } from '../../components/ReminderSettings'
import { useVideoAutoLoad } from '../../hooks/useVideoAutoLoad'
import { usePushDevice } from '../../hooks/usePushDevice'
import { forgetSubscription } from '../../lib/push'
import { useOutboxEntries } from '../../hooks/useOutboxEntries'
import { practiceOutbox } from '../../lib/outbox/instance'
import { clearPersistedQueries } from '../../lib/persistedQueries'
import { settingsQueries, updateSettings } from '../../api/settings'
import type { Settings } from '../../api/types'
import { UpgradeForm } from '../../components/UpgradeForm'
import { DeviceSettings } from '../../components/DeviceSettings'
import { PasskeySettings } from '../../components/PasskeySettings'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import { AppVersionSettings } from '../../components/AppVersionSettings'
import { resetTourProgress } from '../../lib/tour'
import { dangerColor } from '../../colors'
import { errorMessage } from '../../api/auth'
import { useTranslation } from 'react-i18next'
import { noun } from '../../lib/noun'
import { failedText } from '../../lib/translationText'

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
  const [instagram, setInstagram] = useVideoAutoLoad('Instagram')
  const [youtube, setYoutube] = useVideoAutoLoad('YouTube')
  const pushDevice = usePushDevice()
  const settings = settingsQuery.data
  if (!settings) return <Loader />
  return (
    <Stack gap="md" maw={640}>
      <Paper p="md" radius="md">
        <Stack gap="sm">
          <Title order={5}>{t('profile.settings.appearance')}</Title>
          <Stack gap={4}>
            <Text size="sm" fw={500}>
              {t('profile.settings.colorScheme')}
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
                { value: 'auto', label: t('profile.settings.system') },
                { value: 'light', label: t('profile.settings.light') },
                { value: 'dark', label: t('profile.settings.dark') },
              ]}
              w={300}
            />
            <Text size="xs" c="dimmed">
              {t('profile.settings.systemFollowsDevices')}
            </Text>
          </Stack>
        </Stack>
      </Paper>
      <Paper p="md" radius="md">
        <Stack gap="sm">
          <Title order={5}>{t('profile.settings.privacy')}</Title>
          <Switch
            label={t('profile.settings.autoLoadVideo', { provider: 'Instagram' })}
            description={t('profile.settings.videoCookies', { provider: 'Instagram' })}
            checked={instagram}
            onChange={(event) => setInstagram(event.currentTarget.checked)}
          />
          <Switch
            label={t('profile.settings.autoLoadVideo', { provider: 'YouTube' })}
            description={t('profile.settings.videoCookies', { provider: 'YouTube' })}
            checked={youtube}
            onChange={(event) => setYoutube(event.currentTarget.checked)}
          />
        </Stack>
      </Paper>
      {meQuery.data && <LocalClipSettings key={meQuery.data.id} userId={meQuery.data.id} />}
      <ReminderSettings
        device={pushDevice}
        settings={settings}
        saving={update.isPending}
        onChange={(patch) => update.mutate(patch)}
      />
      <Paper p="md" radius="md">
        <Stack gap="sm">
          <Title order={5}>{t('common.practice')}</Title>
          <NumberInput
            label={t('profile.settings.snoozeSuggestions')}
            description={t('profile.settings.snoozingTrickHavent')}
            rightSection={
              <Text size="xs" c="dimmed" pr="xs">
                {noun('day', 2)}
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
              {t('common.label', {
                label: failedText('save'),
              })}{' '}
              {errorMessage(update.error)}
            </Text>
          ) : null}
        </Stack>
      </Paper>
      <Paper p="md" radius="md">
        <Stack gap="sm">
          <Title order={5}>{t('common.email')}</Title>
          <Switch
            label={t('common.emailNews')}
            description={t('common.nowNewFeatures')}
            checked={settings.newsEmails}
            disabled={update.isPending}
            onChange={(e) => update.mutate({ newsEmails: e.currentTarget.checked })}
          />
        </Stack>
      </Paper>
      <Paper p="md" radius="md">
        <Stack gap="sm" align="flex-start">
          <Title order={5}>{t('common.guidedTour')}</Title>
          <Text size="sm" c="dimmed">
            {t('profile.settings.walkThroughPractice')}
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
              ? t('profile.settings.takeTourAgain')
              : t('profile.settings.tourRunning')}
          </Button>
        </Stack>
      </Paper>
      <Paper p="md" radius="md">
        <Stack gap="sm">
          <Title order={5}>{t('watch.devices.title')}</Title>
          <DeviceSettings />
        </Stack>
      </Paper>
      <AppVersionSettings />
      <AccountSettings />
    </Stack>
  )
}

/** Who is signed in, and the way out: of this browser, or of every session. */
function AccountSettings() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const me = useCurrentUser().data
  const logoutMutation = useMutation({
    // This browser stops getting the account's notifications first.
    mutationFn: async (everywhere: boolean) => {
      await forgetSubscription()
      await (everywhere ? logoutEverywhere() : logout())
      // A guest cannot sign in again. Regular accounts keep their copies.
      if (me?.isGuest) await clearClips(me.id).catch(() => undefined)
    },
    onSuccess: async () => {
      await clearPersistedQueries(queryClient)
    },
  })
  const unsent = useOutboxEntries()
  // Which log out the dialog is confirming: everywhere always asks first.
  const [asking, setAsking] = useState<'here' | 'everywhere' | null>(null)
  const everywhere = asking === 'everywhere'
  const confirm = () => {
    setAsking(null)
    logoutMutation.mutate(everywhere)
  }
  return (
    <Paper p="md" radius="md">
      <Stack gap="sm">
        <Title order={5}>{noun('account', 1, 'title')}</Title>
        {me?.isGuest ? (
          <Stack gap="xs">
            <Text size="sm">{t('profile.settings.usingGuestAccount')}</Text>
            <UpgradeForm />
          </Stack>
        ) : me ? (
          <>
            <Text size="sm">
              {t('profile.settings.signed')} <b>{me.username}</b> ({me.email})
            </Text>
            <PasskeySettings />
          </>
        ) : null}
        <Group>
          <Button
            variant="light"
            color={dangerColor}
            leftSection={<LogOutIcon size={14} />}
            onClick={() =>
              me?.isGuest || unsent.length > 0 ? setAsking('here') : logoutMutation.mutate(false)
            }
            loading={logoutMutation.isPending && !logoutMutation.variables}
          >
            {t('profile.settings.log')}
          </Button>
          {me && !me.isGuest ? (
            <Button
              variant="subtle"
              color={dangerColor}
              onClick={() => setAsking('everywhere')}
              loading={logoutMutation.isPending && logoutMutation.variables}
            >
              {t('profile.settings.logEverywhere')}
            </Button>
          ) : null}
        </Group>
      </Stack>
      <Modal
        opened={asking !== null}
        onClose={() => setAsking(null)}
        title={
          everywhere
            ? t('profile.settings.logEverywhereTitle')
            : me?.isGuest
              ? t('profile.settings.logGuestAccount')
              : t('profile.settings.logUnsyncedPractice')
        }
      >
        <Stack gap="sm">
          {everywhere ? <Text size="sm">{t('profile.settings.logEverywhereEnds')}</Text> : null}
          {me?.isGuest ? (
            <Text size="sm">{t('profile.settings.guestAccountKept')}</Text>
          ) : unsent.length > 0 ? (
            <Text size="sm">
              {t('profile.settings.countWritesDevice', { count: unsent.length })}
            </Text>
          ) : null}
          <Group justify="flex-end">
            {me?.isGuest ? (
              <Button
                onClick={async () => {
                  // A guest logging out loses its data for good, queued writes too.
                  await practiceOutbox.discardUser(me.id)
                  confirm()
                }}
              >
                {t('profile.settings.logAnyway')}
              </Button>
            ) : unsent.length > 0 ? (
              <>
                <Button
                  variant="subtle"
                  color={dangerColor}
                  onClick={async () => {
                    if (me) await practiceOutbox.discardUser(me.id)
                    confirm()
                  }}
                >
                  {t('common.discard')}
                </Button>
                <Button onClick={confirm}>{t('profile.settings.keepNextLog')}</Button>
              </>
            ) : (
              // Also when the writes went out while the dialog was open.
              <Button color={dangerColor} onClick={confirm}>
                {everywhere ? t('profile.settings.logEverywhere') : t('profile.settings.log')}
              </Button>
            )}
          </Group>
        </Stack>
      </Modal>
    </Paper>
  )
}

function LocalClipSettings({ userId }: { userId: string }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const { data: count } = useQuery(clipQueries.count(userId))
  const [confirm, setConfirm] = useState(false)
  if (!count) return null
  return (
    <Paper p="md">
      <Stack gap="xs" align="flex-start">
        <Title order={5}>{t('clips.onDevice')}</Title>
        <Button variant="subtle" color={dangerColor} onClick={() => setConfirm(true)}>
          {t('clips.clear', { count })}
        </Button>
        <DeleteConfirmModal
          opened={confirm}
          onClose={() => setConfirm(false)}
          what={t('clips.all')}
          onConfirm={async () => {
            await clearClips(userId)
            await client.invalidateQueries({ queryKey: clipQueries.all(userId) })
          }}
        />
      </Stack>
    </Paper>
  )
}
