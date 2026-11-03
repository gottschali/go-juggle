import {
  Anchor,
  Badge,
  Button,
  Modal,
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
import { ReminderSettings } from '../components/ReminderSettings'
import { usePushDevice } from '../hooks/usePushDevice'
import { forgetSubscription } from '../lib/push'
import { useOutboxEntries } from '../hooks/useOutboxEntries'
import { practiceOutbox } from '../lib/outbox/instance'
import { clearPersistedQueries } from '../lib/persistedQueries'
import { apiUrl } from '../api/client'
import { trickLabel, trickQueries } from '../api/tricks'
import { settingsQueries, updateSettings } from '../api/settings'
import { statsQueries } from '../api/stats'
import { listQueries } from '../api/lists'
import { goalQueries } from '../api/goals'
import { MilestoneMark } from '../components/MilestoneMark'
import type { Goal, Settings, TrickList } from '../api/types'
import {
  goalAchievedOn,
  goalOrderOptions,
  goalSummary,
  sortGoals,
  type GoalOrder,
} from '../lib/goals'
import { PracticeLogTable } from '../components/PracticeLogTable'
import { ResponsiveDataTable } from '../components/ResponsiveDataTable'
import { TrickCard } from '../components/TrickTable'
import { PatternPreview } from '../components/PatternPreview'
import { applyDirection, compareBy } from '../lib/tableSort'
import type { TrickRow } from '../lib/trickFilter'
import type { DataTableSortStatus } from 'mantine-datatable'
import { PracticeActivity } from '../components/PracticeActivity'
import { PracticePlans } from '../components/PracticePlans'
import { PracticeRoutines } from '../components/PracticeRoutines'
import { RequireSession } from '../components/RequireSession'
import { UpgradeForm } from '../components/UpgradeForm'
import { ListGroup } from '../components/TrickListsPanel'
import { HelpPreview } from '../components/HelpPreview'
import { ListIcon } from '../components/ListIcon'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { helpHref, listHref, trickHref } from '../lib/routes'
import type { ListOrder } from '../lib/listSort'
import classes from './ProfilePage.module.css'
import { AppVersionSettings } from '../components/AppVersionSettings'
import { resetTourProgress } from '../lib/tour'
import { accentColor, achievedColor, dangerColor } from '../colors'
import { errorMessage } from '../api/auth'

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
      <Paper p="sm" radius="md">
        {content}
      </Paper>
    )
  }
  return (
    <Paper p="sm" radius="md" component={Link} to={to} className={classes.linkTile}>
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

const trickSortKeys: Record<string, (r: TrickRow) => string | number> = {
  name: (r) => trickLabel(r.trick).toLowerCase(),
  siteswap: (r) => r.trick.siteswap ?? '',
  props: (r) => r.trick.props ?? 0,
  difficulty: (r) => r.trick.difficulty ?? 0,
}

function TricksTab() {
  const tricksQuery = useQuery(trickQueries.list())
  const [sortStatus, setSortStatus] = useState<DataTableSortStatus<TrickRow>>({
    columnAccessor: 'name',
    direction: 'asc',
  })
  if (tricksQuery.isLoading) return <Loader />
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
  const rows = tricks.map((trick) => ({ trick }))
  const sorted = [...rows].sort((a, b) =>
    applyDirection(compareBy(a, b, trickSortKeys[sortStatus.columnAccessor]), sortStatus.direction),
  )
  return (
    <ResponsiveDataTable<TrickRow>
      records={sorted}
      idAccessor={(r) => r.trick.id}
      sortStatus={sortStatus}
      onSortStatusChange={setSortStatus}
      highlightOnHover
      verticalSpacing={4}
      renderCard={(row) => <TrickCard row={row} linked withoutLastPracticed />}
      renderCardAside={({ trick }) =>
        trick.siteswap ? <PatternPreview pattern={trick.siteswap} /> : null
      }
      columns={[
        {
          accessor: 'name',
          title: 'Trick',
          sortable: true,
          render: ({ trick }) => (
            <Anchor component={Link} to={trickHref(trick.id)} size="sm">
              {trickLabel(trick)}
            </Anchor>
          ),
        },
        {
          accessor: 'siteswap',
          title: 'Siteswap',
          sortable: true,
          render: ({ trick }) => trick.siteswap ?? '',
        },
        {
          accessor: 'props',
          title: 'Props',
          sortable: true,
          textAlign: 'right',
          render: ({ trick }) => trick.props ?? '',
        },
        {
          accessor: 'difficulty',
          title: 'Difficulty',
          sortable: true,
          textAlign: 'right',
          render: ({ trick }) => trick.difficulty ?? '',
        },
      ]}
    />
  )
}

function ListsTab() {
  const [order, setOrder] = useState<ListOrder>('progress')
  const listsQuery = useQuery(listQueries.list())
  if (listsQuery.isLoading) return <Loader />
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

function GoalTrick({ goal }: { goal: Goal }) {
  return (
    <Group gap={4} wrap="nowrap" miw={0}>
      {goal.milestone ? <MilestoneMark /> : null}
      <Anchor
        component={Link}
        to={trickHref(goal.trickId)}
        size="sm"
        fw={goal.milestone ? 700 : undefined}
        truncate
      >
        {goal.trick.name ?? goal.trick.siteswap ?? 'Trick'}
      </Anchor>
    </Group>
  )
}

/** The list a goal sits on, if any, linked. */
function GoalList({ goal, lists }: { goal: Goal; lists?: TrickList[] }) {
  const list = goal.listId ? lists?.find((l) => l.id === goal.listId) : undefined
  if (!list) return null
  return (
    <Anchor component={Link} to={listHref(list.id)} size="xs" c="dimmed">
      <Group gap={2} wrap="nowrap">
        <ListIcon name={list.icon} size={12} />
        {list.name}
      </Group>
    </Anchor>
  )
}

function GoalProgress({ goal }: { goal: Goal }) {
  return (
    <Progress
      value={goal.progress * 100}
      size="sm"
      color={goal.achieved ? achievedColor : accentColor}
    />
  )
}

/** When it was achieved, or how far along it is. */
function GoalStatus({ goal }: { goal: Goal }) {
  if (!goal.achieved) {
    return (
      <Text size="xs" c="dimmed">
        {Math.round(goal.progress * 100)}%
      </Text>
    )
  }
  const achievedOn = goalAchievedOn(goal)
  return (
    <Tooltip
      label={achievedOn ? `Achieved on ${new Date(achievedOn).toLocaleString()}` : 'Achieved'}
      disabled={!achievedOn}
    >
      <Badge color={achievedColor} tt="none">
        {achievedOn ? new Date(achievedOn).toLocaleDateString() : 'Achieved'}
      </Badge>
    </Tooltip>
  )
}

function GoalsTab() {
  const [order, setOrder] = useState<GoalOrder>('progress')
  const goalsQuery = useQuery(goalQueries.list())
  // Names the list a goal sits on, so the row can link to it.
  const listsQuery = useQuery(listQueries.list())
  const goals = goalsQuery.data ?? []

  if (goalsQuery.isLoading) return <Loader />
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
      <ResponsiveDataTable<Goal>
        records={sortGoals(goals, order)}
        verticalSpacing={4}
        noHeader
        renderCard={(g) => (
          <Stack gap={4}>
            <Group gap="xs" justify="space-between" wrap="nowrap">
              <GoalTrick goal={g} />
              <GoalStatus goal={g} />
            </Group>
            <Text size="xs" c="dimmed">
              {goalSummary(g)}
            </Text>
            <GoalProgress goal={g} />
            <GoalList goal={g} lists={listsQuery.data} />
          </Stack>
        )}
        columns={[
          { accessor: 'trick', render: (g) => <GoalTrick goal={g} /> },
          {
            accessor: 'summary',
            render: (g) => <Text size="sm">{goalSummary(g)}</Text>,
          },
          { accessor: 'list', render: (g) => <GoalList goal={g} lists={listsQuery.data} /> },
          { accessor: 'progress', width: 160, render: (g) => <GoalProgress goal={g} /> },
          {
            accessor: 'status',
            width: 150,
            textAlign: 'right',
            render: (g) => <GoalStatus goal={g} />,
          },
        ]}
      />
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

/** Settings, grouped by topic. */
function SettingsTab() {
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
      <Paper p="md" radius="md">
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
      <ReminderSettings
        device={pushDevice}
        settings={settings}
        saving={update.isPending}
        onChange={(patch) => update.mutate(patch)}
      />
      <Paper p="md" radius="md">
        <Stack gap="sm">
          <Title order={5}>Practice</Title>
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
              Could not save: {errorMessage(update.error)}
            </Text>
          ) : null}
        </Stack>
      </Paper>
      <Paper p="md" radius="md">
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
      <Paper p="md" radius="md">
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
    // This browser stops getting the account's notifications first.
    mutationFn: async () => {
      await forgetSubscription()
      await logout()
    },
    onSuccess: async () => {
      await clearPersistedQueries(queryClient)
    },
  })
  const unsent = useOutboxEntries().filter((e) => e.userId === me?.id)
  const [asking, setAsking] = useState(false)
  return (
    <Paper p="md" radius="md">
      <Stack gap="sm">
        <Title order={5}>Account</Title>
        {me?.isGuest ? (
          <Stack gap="xs">
            <Text size="sm">
              You are using a guest account. Your practice is only in this browser and not backed
              up.
            </Text>
            <UpgradeForm />
          </Stack>
        ) : me ? (
          <Text size="sm">
            Signed in as <b>{me.username}</b> ({me.email})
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
            Log out
          </Button>
        </Group>
      </Stack>
      <Modal
        opened={asking}
        onClose={() => setAsking(false)}
        title={me?.isGuest ? 'Log out of the guest account?' : 'Log out with unsynced practice?'}
      >
        <Stack gap="sm">
          {me?.isGuest ? (
            <Text size="sm">
              A guest account is kept by this browser alone. Logging out loses everything in it for
              good. Add an email above to keep it.
            </Text>
          ) : (
            <Text size="sm">
              {unsent.length} {unsent.length === 1 ? 'write is' : 'writes are'} on this device and
              not on the server yet. Keep them and they go out when you log in again, or discard
              them.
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
                Discard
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
              {me?.isGuest ? 'Log out anyway' : 'Keep for next log in'}
            </Button>
          </Group>
        </Stack>
      </Modal>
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
export default function ProfilePage() {
  return (
    <Container size="lg">
      <RequireSession>
        <Profile />
      </RequireSession>
    </Container>
  )
}
