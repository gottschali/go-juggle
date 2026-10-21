import {
  Anchor,
  Badge,
  Button,
  Container,
  Group,
  Loader,
  NumberInput,
  Paper,
  Progress,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Table,
  Tabs,
  Text,
  Title,
  Tooltip,
  useMantineColorScheme,
} from '@mantine/core'
import {
  AccountIcon,
  DashboardIcon,
  DownloadIcon,
  GoalIcon,
  LogOutIcon,
  PracticeIcon,
  PracticeLogIcon,
  SettingsIcon,
  SortDescendingIcon,
  TourIcon,
  TrickLibraryIcon,
  TrickListsIcon,
} from '../icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { logout } from '../api/auth'
import { apiUrl } from '../api/client'
import { trickLabel, trickQueries } from '../api/tricks'
import { settingsQueries, updateSettings } from '../api/settings'
import { statsQueries } from '../api/stats'
import { listQueries } from '../api/lists'
import { goalQueries } from '../api/goals'
import type { Settings } from '../api/types'
import {
  goalAchievedOn,
  goalOrderOptions,
  goalSummary,
  sortGoals,
  type GoalOrder,
} from '../lib/goals'
import { PracticeLogTable } from '../components/PracticeLogTable'
import { PracticeActivity } from '../components/PracticeActivity'
import { PracticePlans } from '../components/PracticePlans'
import { PracticeRoutines } from '../components/PracticeRoutines'
import { RequireSession } from '../components/RequireSession'
import { ListGroup } from '../components/TrickListsPanel'
import { ListIcon } from '../components/ListIcon'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { helpHref, listHref, trickHref } from '../lib/routes'
import type { ListOrder } from '../lib/listSort'
import classes from './ProfilePage.module.css'
import { AppVersionSettings } from '../components/AppVersionSettings'
import { resetTourProgress } from '../lib/tour'
import { invalidateSession } from '../lib/invalidate'
import { accentColor, achievedColor, dangerColor } from '../colors'

/** A number with its label; with to, the whole tile links to where the number comes from. */
function StatTile({ label, value, to }: { label: string; value: ReactNode; to?: string }) {
  const content = (
    <>
      <Text size="xs" c="dimmed" tt="uppercase" fw={600}>
        {label}
      </Text>
      <Text size="xl" fw={700} style={{ fontVariantNumeric: 'tabular-nums' }}>
        {value}
      </Text>
    </>
  )
  if (!to) {
    return (
      <Paper withBorder p="sm" radius="md">
        {content}
      </Paper>
    )
  }
  return (
    <Paper withBorder p="sm" radius="md" component={Link} to={to} className={classes.linkTile}>
      {content}
    </Paper>
  )
}

function Overview() {
  const summaryQuery = useQuery(statsQueries.summary())
  const tricksQuery = useQuery(trickQueries.list())
  const listsQuery = useQuery(listQueries.list())
  const goalsQuery = useQuery(goalQueries.list())
  const summary = summaryQuery.data
  const goals = goalsQuery.data ?? []
  // achieved also counts goals the logs reached, not only ones marked achieved.
  const achieved = goals.filter((g) => g.achieved).length
  const count = (n: number | undefined) => (n == null ? <Loader size="xs" /> : n)

  return (
    <Stack gap="md">
      <PracticeActivity />
      <SimpleGrid cols={{ base: 2, sm: 3 }} spacing="sm">
        <StatTile label="Tricks" value={count(tricksQuery.data?.length)} to="/apps/tricks" />
        <StatTile
          label="Lists"
          value={count(listsQuery.data?.filter((l) => l.owned).length)}
          to="/apps/lists"
        />
        <StatTile
          label="Goals achieved"
          value={goalsQuery.data ? `${achieved} / ${goals.length}` : <Loader size="xs" />}
          to="/profile?tab=goals"
        />
        <StatTile label="Practice logs" value={count(summary?.totalLogs)} to="/profile?tab=logs" />
        <StatTile
          label="Tricks practiced"
          value={count(summary?.tricksPracticed)}
          to="/profile?tab=logs"
        />
        <StatTile
          label="Sessions"
          value={count(summary?.sessionsWithLogs)}
          to="/apps/practice-log"
        />
      </SimpleGrid>
    </Stack>
  )
}

function TricksTab() {
  const tricksQuery = useQuery(trickQueries.list())
  if (tricksQuery.isLoading) return <Loader size="sm" />
  const tricks = tricksQuery.data ?? []
  if (tricks.length === 0) {
    return (
      <Text size="sm" c="dimmed">
        No tricks yet. Add some in the{' '}
        <Anchor component={Link} to="/apps/tricks">
          Trick Library
        </Anchor>
        .
      </Text>
    )
  }
  return (
    <Table.ScrollContainer minWidth={420}>
      <Table verticalSpacing={4} highlightOnHover>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Trick</Table.Th>
            <Table.Th>Siteswap</Table.Th>
            <Table.Th ta="right">Props</Table.Th>
            <Table.Th ta="right">Difficulty</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {tricks.map((t) => (
            <Table.Tr key={t.id}>
              <Table.Td>
                <Anchor component={Link} to={trickHref(t.id)} size="sm">
                  {trickLabel(t)}
                </Anchor>
              </Table.Td>
              <Table.Td>{t.siteswap ?? ''}</Table.Td>
              <Table.Td ta="right">{t.props ?? ''}</Table.Td>
              <Table.Td ta="right">{t.difficulty ?? ''}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  )
}

function ListsTab() {
  const [order, setOrder] = useState<ListOrder>('progress')
  const listsQuery = useQuery(listQueries.list())
  if (listsQuery.isLoading) return <Loader size="sm" />
  const lists = listsQuery.data ?? []
  return (
    <Stack gap="md">
      <ListGroup
        title="Your lists"
        lists={lists.filter((l) => l.owned)}
        empty={'No lists yet. Make one in Trick Lists to collect tricks and set goals on them.'}
        order={order}
        onOrderChange={setOrder}
      />
      <ListGroup title="Following" lists={lists.filter((l) => l.following)} />
    </Stack>
  )
}

function GoalsTab() {
  const [order, setOrder] = useState<GoalOrder>('progress')
  const goalsQuery = useQuery(goalQueries.list())
  // Names the list a goal sits on, so the row can link to it.
  const listsQuery = useQuery(listQueries.list())
  const goals = goalsQuery.data ?? []

  if (goalsQuery.isLoading) return <Loader size="sm" />
  if (goals.length === 0) {
    return (
      <Text size="sm" c="dimmed">
        No goals yet. Set one from a trick's page.
      </Text>
    )
  }
  return (
    <Stack gap="xs">
      <Group justify="flex-end">
        <Select
          size="xs"
          aria-label="Sort goals"
          leftSection={<SortDescendingIcon size={14} />}
          data={goalOrderOptions}
          value={order}
          onChange={(v) => v && setOrder(v as GoalOrder)}
          allowDeselect={false}
          w={180}
        />
      </Group>
      <Table.ScrollContainer minWidth={600}>
        <Table verticalSpacing={4}>
          <Table.Tbody>
            {sortGoals(goals, order).map((g) => {
              const achievedOn = goalAchievedOn(g)
              return (
                <Table.Tr key={g.id}>
                  <Table.Td>
                    <Anchor component={Link} to={trickHref(g.trickId)} size="sm">
                      {g.trick.name ?? g.trick.siteswap ?? 'Trick'}
                    </Anchor>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{goalSummary(g)}</Text>
                  </Table.Td>
                  <Table.Td>
                    {(() => {
                      const list = g.listId
                        ? listsQuery.data?.find((l) => l.id === g.listId)
                        : undefined
                      if (!list) return null
                      return (
                        <Anchor component={Link} to={listHref(list.id)} size="xs" c="dimmed">
                          <Group gap={2} wrap="nowrap">
                            <ListIcon name={list.icon} size={12} />
                            {list.name}
                          </Group>
                        </Anchor>
                      )
                    })()}
                  </Table.Td>
                  <Table.Td w={160}>
                    <Progress
                      value={g.progress * 100}
                      size="sm"
                      color={g.achieved ? achievedColor : accentColor}
                    />
                  </Table.Td>
                  <Table.Td ta="right" w={150}>
                    {g.achieved ? (
                      <Tooltip
                        label={
                          achievedOn
                            ? `Achieved on ${new Date(achievedOn).toLocaleString()}`
                            : 'Achieved'
                        }
                        disabled={!achievedOn}
                      >
                        <Badge color={achievedColor} variant="light" tt="none">
                          {achievedOn ? new Date(achievedOn).toLocaleDateString() : 'Achieved'}
                        </Badge>
                      </Tooltip>
                    ) : (
                      <Text size="xs" c="dimmed">
                        {Math.round(g.progress * 100)}%
                      </Text>
                    )}
                  </Table.Td>
                </Table.Tr>
              )
            })}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </Stack>
  )
}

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
        <Anchor component={Link} to={helpHref('plans')}>
          what plans and routines are
        </Anchor>
        .
      </Text>
    </Stack>
  )
}

/** Settings, grouped by topic. */
function SettingsTab() {
  const queryClient = useQueryClient()
  const settingsQuery = useQuery(settingsQueries.current())
  const update = useMutation({
    mutationFn: updateSettings,
    onSuccess: (settings) => queryClient.setQueryData(settingsQueries.current().queryKey, settings),
  })
  const { setColorScheme } = useMantineColorScheme()
  const meQuery = useCurrentUser()
  const settings = settingsQuery.data
  if (!settings) return <Loader size="sm" />
  return (
    <Stack gap="md" maw={640}>
      <Paper withBorder p="md" radius="md">
        <Stack gap="sm">
          <Title order={5}>Appearance</Title>
          <Stack gap={4}>
            <Text size="sm" fw={500}>
              Color scheme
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
                { value: 'auto', label: 'System' },
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
              w={300}
            />
            <Text size="xs" c="dimmed">
              System follows your device's light or dark mode.
            </Text>
          </Stack>
        </Stack>
      </Paper>
      <Paper withBorder p="md" radius="md">
        <Stack gap="sm">
          <Title order={5}>Practice</Title>
          <Switch
            label="Practice reminders"
            description="On days you haven't practiced yet, show a reminder in the app and a badge on the installed app's icon, so your streak doesn't slip."
            checked={settings.practiceReminders}
            disabled={update.isPending}
            onChange={(e) => update.mutate({ practiceReminders: e.currentTarget.checked })}
          />
          <NumberInput
            label="Snooze suggestions for"
            description={
              'Snoozing a trick in "Haven\'t practiced in a while" hides it this many days.'
            }
            rightSection={
              <Text size="xs" c="dimmed" pr="xs">
                days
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
              Could not save: {(update.error as Error).message}
            </Text>
          ) : null}
        </Stack>
      </Paper>
      <Paper withBorder p="md" radius="md">
        <Stack gap="sm">
          <Title order={5}>Email</Title>
          <Switch
            label="Email me about news"
            description="Now and then, about new features. Your address is never shared with third parties."
            checked={settings.newsEmails}
            disabled={update.isPending}
            onChange={(e) => update.mutate({ newsEmails: e.currentTarget.checked })}
          />
        </Stack>
      </Paper>
      <Paper withBorder p="md" radius="md">
        <Stack gap="sm" align="flex-start">
          <Title order={5}>Guided tour</Title>
          <Text size="sm" c="dimmed">
            A walk through the practice side, step by step: add and copy tricks, find them, set a
            goal, put it on a list, and log your practice.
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
            {settings.tourCompleted ? 'Take the tour again' : 'The tour is running'}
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
  const queryClient = useQueryClient()
  const me = useCurrentUser().data
  const logoutMutation = useMutation({
    mutationFn: logout,
    onSuccess: () => invalidateSession(queryClient),
  })
  return (
    <Paper withBorder p="md" radius="md">
      <Stack gap="sm">
        <Title order={5}>Account</Title>
        {me ? (
          <Text size="sm">
            Signed in as <b>{me.username}</b> ({me.email})
          </Text>
        ) : null}
        <Group>
          <Button
            variant="light"
            color={dangerColor}
            leftSection={<LogOutIcon size={14} />}
            onClick={() => logoutMutation.mutate()}
            loading={logoutMutation.isPending}
          >
            Log out
          </Button>
        </Group>
      </Stack>
    </Paper>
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
          <Overview />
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
export function ProfilePage() {
  return (
    <Container size="lg">
      <RequireSession>
        <Profile />
      </RequireSession>
    </Container>
  )
}
