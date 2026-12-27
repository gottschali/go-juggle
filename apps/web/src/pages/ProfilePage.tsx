import { Box, Container, Group, Stack, Tabs, Text, Title } from '@mantine/core'
import {
  DashboardIcon,
  GoalIcon,
  PracticeIcon,
  PracticeLogIcon,
  ProfileIcon,
  SettingsIcon,
  TrickLibraryIcon,
  TrickListsIcon,
} from '../icons'
import { useUrlState, type PROFILE_TABS } from '../lib/urlState'
import { PracticeLogTable } from '../components/PracticeLogTable'
import { PracticePlans } from '../components/PracticePlans'
import { PracticeRoutines } from '../components/PracticeRoutines'
import { RequireSession } from '../components/RequireSession'
import { OwnAvatar } from '../components/UserAvatar'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { Overview } from './profile/OverviewTab'
import { ListsTab, TricksTab } from './profile/LibraryTabs'
import { GoalsTab } from './profile/GoalsTab'
import { ProfileSettings } from './profile/ProfileSettings'
import { SettingsTab } from './profile/SettingsTab'
import { StatsTab } from './profile/StatsTab'
import { useTranslation } from 'react-i18next'
import { noun } from '../lib/noun'

/**
 * What the user has planned, beside their tricks and lists: the plans
 * waiting to be run and the routines they keep. The Practice Log is where
 * these are used; this is the same shelf as the Tricks and Lists tabs, so
 * everything of theirs can be found in one place without another nav
 * entry.
 */
function PracticeTab() {
  return (
    <Stack gap="lg">
      <PracticePlans />
      <PracticeRoutines />
    </Stack>
  )
}

function LogsTab() {
  const [page, setPage] = useUrlState('page')
  const [pageSize, setPageSize] = useUrlState('pageSize')
  return (
    <PracticeLogTable
      page={page}
      onPageChange={(p) => void setPage(p)}
      pageSize={pageSize}
      onPageSizeChange={(size) => {
        void setPageSize(size)
        void setPage(null)
      }}
    />
  )
}

type ProfileTab = (typeof PROFILE_TABS)[number]

function Profile() {
  const { t } = useTranslation()
  const meQuery = useCurrentUser()
  const [tab, setTab] = useUrlState('profileTab')
  const [, setPage] = useUrlState('page')
  const me = meQuery.data

  return (
    <Stack gap="md">
      <Group justify="space-between" align="flex-start">
        <Group gap="sm" wrap="nowrap" miw={0}>
          {me ? <OwnAvatar username={me.username} size={48} /> : null}
          <div style={{ minWidth: 0 }}>
            <Title order={2}>{me?.username}</Title>
            {me ? (
              <Text size="sm" c="dimmed">
                {t('profile.emailMemberSince', {
                  email: me.email,
                  val: new Date(me.createdAt).toLocaleDateString(undefined, {
                    year: 'numeric',
                    month: 'long',
                  }),
                })}
              </Text>
            ) : null}
          </div>
        </Group>
      </Group>
      <Tabs
        value={tab}
        onChange={(v) => {
          // The logs and the tricks share the page's key.
          void setPage(null)
          void setTab(v as ProfileTab | null)
        }}
        keepMounted={false}
      >
        <Tabs.List>
          <Tabs.Tab value="overview" leftSection={<DashboardIcon size={14} />}>
            {t('profile.overview')}
          </Tabs.Tab>
          <Tabs.Tab value="logs" leftSection={<PracticeLogIcon size={14} />}>
            {noun('log', 2, 'title')}
          </Tabs.Tab>
          <Tabs.Tab value="tricks" leftSection={<TrickLibraryIcon size={14} />}>
            {noun('trick', 2, 'title')}
          </Tabs.Tab>
          <Tabs.Tab value="lists" leftSection={<TrickListsIcon size={14} />}>
            {noun('list', 2, 'title')}
          </Tabs.Tab>
          <Tabs.Tab value="goals" leftSection={<GoalIcon size={14} />}>
            {noun('goal', 2, 'title')}
          </Tabs.Tab>
          <Tabs.Tab value="practice" leftSection={<PracticeIcon size={14} />}>
            {t('common.practice')}
          </Tabs.Tab>
          <Tabs.Tab value="juggler" leftSection={<ProfileIcon size={14} />}>
            {t('profile.settings.jugglerProfile')}
          </Tabs.Tab>
          <Tabs.Tab value="settings" leftSection={<SettingsIcon size={14} />}>
            {t('common.settings')}
          </Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="overview" pt="md">
          <Stack gap="lg">
            <Overview />
            <StatsTab />
          </Stack>
        </Tabs.Panel>
        <Tabs.Panel value="logs" pt="md">
          <LogsTab />
        </Tabs.Panel>
        <Tabs.Panel value="tricks" pt="md">
          <TricksTab />
        </Tabs.Panel>
        <Tabs.Panel value="lists" pt="md">
          <ListsTab />
        </Tabs.Panel>
        <Tabs.Panel value="goals" pt="md">
          <GoalsTab />
        </Tabs.Panel>
        <Tabs.Panel value="practice" pt="md">
          <PracticeTab />
        </Tabs.Panel>
        <Tabs.Panel value="juggler" pt="md">
          <Box maw={640}>
            <ProfileSettings />
          </Box>
        </Tabs.Panel>
        <Tabs.Panel value="settings" pt="md">
          <SettingsTab />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  )
}

/** The signed-in user's profile: their tricks, lists, goals, and practice totals. */
export default function ProfilePage() {
  return (
    <Container size="lg">
      <RequireSession>
        <Profile />
      </RequireSession>
    </Container>
  )
}
