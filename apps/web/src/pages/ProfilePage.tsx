import { Anchor, Button, Container, Group, Stack, Tabs, Text, Title, Tooltip } from '@mantine/core'
import {
  AccountIcon,
  DashboardIcon,
  DownloadIcon,
  GoalIcon,
  PracticeIcon,
  PracticeLogIcon,
  SettingsIcon,
  TrickLibraryIcon,
  TrickListsIcon,
} from '../icons'
import { Link, useSearchParams } from 'react-router-dom'
import { apiUrl } from '../api/client'
import { PracticeLogTable } from '../components/PracticeLogTable'
import { PracticePlans } from '../components/PracticePlans'
import { PracticeRoutines } from '../components/PracticeRoutines'
import { RequireSession } from '../components/RequireSession'
import { HelpPreview } from '../components/HelpPreview'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { helpHref } from '../lib/routes'
import { Overview } from './profile/OverviewTab'
import { ListsTab, TricksTab } from './profile/LibraryTabs'
import { GoalsTab } from './profile/GoalsTab'
import { SettingsTab } from './profile/SettingsTab'
import { StatsTab } from './profile/StatsTab'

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
      <Text size="sm" c="dimmed">
        Run them, log against them and see what is due in the{' '}
        <Anchor component={Link} to="/apps/practice-log">
          Practice Log
        </Anchor>
        , or read{' '}
        <HelpPreview topic="plans">
          <Anchor component={Link} to={helpHref('plans')}>
            what plans and routines are
          </Anchor>
        </HelpPreview>
        .
      </Text>
    </Stack>
  )
}

const tabs = ['overview', 'logs', 'tricks', 'lists', 'goals', 'practice', 'settings'] as const
type Tab = (typeof tabs)[number]

function Profile() {
  const meQuery = useCurrentUser()
  const [searchParams, setSearchParams] = useSearchParams()
  const requested = searchParams.get('tab')
  const tab: Tab = tabs.includes(requested as Tab) ? (requested as Tab) : 'overview'
  const me = meQuery.data

  return (
    <Stack gap="md">
      <Group justify="space-between" align="flex-start">
        <Group gap="sm">
          <AccountIcon size={48} weight="thin" />
          <div>
            <Title order={2}>{me?.username}</Title>
            {me ? (
              <Text size="sm" c="dimmed">
                {me.email} · member since{' '}
                {new Date(me.createdAt).toLocaleDateString(undefined, {
                  year: 'numeric',
                  month: 'long',
                })}
              </Text>
            ) : null}
          </div>
        </Group>
        <Tooltip label="Every practice log, with its trick and session, as a spreadsheet">
          <Button
            component="a"
            href={apiUrl('export/practice-logs.csv')}
            download
            variant="light"
            size="xs"
            leftSection={<DownloadIcon size={14} />}
          >
            Export CSV
          </Button>
        </Tooltip>
      </Group>
      <Tabs
        value={tab}
        onChange={(v) => setSearchParams(v && v !== 'overview' ? { tab: v } : {})}
        keepMounted={false}
      >
        <Tabs.List>
          <Tabs.Tab value="overview" leftSection={<DashboardIcon size={14} />}>
            Overview
          </Tabs.Tab>
          <Tabs.Tab value="logs" leftSection={<PracticeLogIcon size={14} />}>
            Logs
          </Tabs.Tab>
          <Tabs.Tab value="tricks" leftSection={<TrickLibraryIcon size={14} />}>
            Tricks
          </Tabs.Tab>
          <Tabs.Tab value="lists" leftSection={<TrickListsIcon size={14} />}>
            Lists
          </Tabs.Tab>
          <Tabs.Tab value="goals" leftSection={<GoalIcon size={14} />}>
            Goals
          </Tabs.Tab>
          <Tabs.Tab value="practice" leftSection={<PracticeIcon size={14} />}>
            Practice
          </Tabs.Tab>
          <Tabs.Tab value="settings" leftSection={<SettingsIcon size={14} />}>
            Settings
          </Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="overview" pt="md">
          <Stack gap="lg">
            <Overview />
            <StatsTab />
          </Stack>
        </Tabs.Panel>
        <Tabs.Panel value="logs" pt="md">
          <PracticeLogTable />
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
