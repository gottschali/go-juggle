import {
  ActionIcon,
  Alert,
  Anchor,
  Button,
  Code,
  CopyButton,
  Group,
  Menu,
  Modal,
  Paper,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  TextInput,
  Title,
  VisuallyHidden,
} from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  adminQueries,
  resetUserPassword,
  setFeedbackResolved,
  setUserBanned,
  type AdminFeedback,
  type AdminUser,
} from '../api/admin'
import { ErrorAlert } from '../components/ErrorAlert'
import { latestError } from '../lib/notify'
import { AdminAnnouncements } from '../components/AdminAnnouncements'
import { TimeBarChart } from '../components/charts/TimeBarChart'
import { ResponsiveDataTable } from '../components/ResponsiveDataTable'
import { useCurrentUser } from '../hooks/useCurrentUser'
import {
  AdminIcon,
  BanIcon,
  CopyIcon,
  DoneIcon,
  MoreIcon,
  PasswordIcon,
  SearchIcon,
  UndoIcon,
} from '../icons'
import { timeAgo } from '../lib/relativeTime'
import { trickHref } from '../lib/routes'
import { dangerColor, dangerMenuItemProps, neutralColor } from '../colors'
import { errorMessage } from '../api/auth'
import { useUrlState } from '../lib/urlState'
import { StatusMark } from '../components/StatusMark'

/** A headline number with its label. */
function StatTile({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <Paper p="sm" radius="md">
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text size="xl" fw={600}>
        {value.toLocaleString()}
      </Text>
      {hint ? (
        <Text size="xs" c="dimmed">
          {hint}
        </Text>
      ) : null}
    </Paper>
  )
}

const weekFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

function Stats() {
  const statsQuery = useQuery(adminQueries.stats())
  const signups = useMemo(
    () => (statsQuery.data?.signups ?? []).map((w) => ({ t: new Date(w.week), value: w.signups })),
    [statsQuery.data],
  )
  const stats = statsQuery.data
  if (statsQuery.error) {
    return (
      <Alert color={dangerColor} title="Unable to load statistics">
        {errorMessage(statsQuery.error)}
      </Alert>
    )
  }
  if (!stats) return null
  return (
    <Stack gap="md">
      <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="sm">
        <StatTile label="Accounts" value={stats.users} />
        <StatTile label="Guests" value={stats.guests} hint="no email yet, counted in Accounts" />
        <StatTile label="New this week" value={stats.newWeek} />
        <StatTile
          label="Active today"
          value={stats.activeDay}
          hint={`used the app in the last 24 hours, ${stats.guestsActiveDay} of them guests`}
        />
        <StatTile
          label="Active this week"
          value={stats.activeWeek}
          hint={`in the last 7 days, ${stats.guestsActiveWeek} of them guests`}
        />
        <StatTile
          label="Active this month"
          value={stats.activeMonth}
          hint={`in the last 30 days, ${stats.guestsActiveMonth} of them guests`}
        />
        <StatTile label="Banned" value={stats.banned} />
        <StatTile label="Want news emails" value={stats.newsEmails} />
      </SimpleGrid>
      <Paper p="md" radius="md">
        <Stack gap="xs">
          <Text fw={500}>Sign-ups per week</Text>
          <Text size="xs" c="dimmed">
            The last 52 weeks; weeks start on Monday (UTC).
          </Text>
          <TimeBarChart
            data={signups}
            valueLabel="sign-ups"
            formatTime={(t) => `Week of ${weekFormat.format(t)}`}
          />
        </Stack>
      </Paper>
    </Stack>
  )
}

/** Shows a freshly reset password once, for the admin to pass on. */
function NewPasswordModal({
  user,
  password,
  onClose,
}: {
  user: AdminUser | null
  password: string | null
  onClose: () => void
}) {
  return (
    <Modal opened={Boolean(user && password)} onClose={onClose} title="Password reset">
      {user && password ? (
        <Stack gap="sm">
          <Text size="sm">
            {user.username} ({user.email}) has a new password and was logged out everywhere. Pass it
            on; it is not shown again.
          </Text>
          <Group gap="xs">
            <Code fz="md">{password}</Code>
            <CopyButton value={password}>
              {({ copied, copy }) => (
                <ActionIcon onClick={copy} aria-label="Copy password">
                  {copied ? <DoneIcon size={16} /> : <CopyIcon size={16} />}
                </ActionIcon>
              )}
            </CopyButton>
          </Group>
          <Group justify="flex-end">
            <Button onClick={onClose}>Done</Button>
          </Group>
        </Stack>
      ) : null}
    </Modal>
  )
}

const PAGE_SIZE = 25

function Users({ selfId }: { selfId: string }) {
  const queryClient = useQueryClient()
  const [search, setSearch] = useUrlState('search')
  const [debounced] = useDebouncedValue(search.trim(), 300)
  const usersQuery = useQuery(adminQueries.users(debounced))
  const [reset, setReset] = useState<{ user: AdminUser; password: string } | null>(null)
  const [confirming, setConfirming] = useState<{ user: AdminUser; action: 'ban' | 'reset' } | null>(
    null,
  )
  const [page, setPage] = useUrlState('page')
  const users = usersQuery.data ?? []
  const lastPage = Math.max(1, Math.ceil(users.length / PAGE_SIZE))
  const currentPage = Math.min(page, lastPage)

  const refresh = () => queryClient.invalidateQueries({ queryKey: adminQueries.all() })
  const ban = useMutation({
    mutationFn: ({ user, banned }: { user: AdminUser; banned: boolean }) =>
      setUserBanned(user.id, banned),
    onSuccess: () => {
      setConfirming(null)
      refresh()
    },
    meta: { showsError: true },
  })
  const resetPassword = useMutation({
    mutationFn: async (user: AdminUser) => ({ user, password: await resetUserPassword(user.id) }),
    onSuccess: (result) => {
      setConfirming(null)
      setReset(result)
    },
    meta: { showsError: true },
  })

  const nameCell = (u: AdminUser) => (
    <Group gap={6} wrap="nowrap">
      <Text size="sm" fw={500}>
        {u.username}
      </Text>
      {u.isAdmin ? <StatusMark icon={AdminIcon}>Admin</StatusMark> : null}
      {u.bannedAt ? (
        <StatusMark icon={BanIcon} color={dangerColor}>
          Banned
        </StatusMark>
      ) : null}
    </Group>
  )
  const actionsCell = (u: AdminUser) =>
    u.id === selfId ? null : (
      <Menu position="bottom-end">
        <Menu.Target>
          <ActionIcon color={neutralColor} aria-label={`Actions for ${u.username}`}>
            <MoreIcon size={16} />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Item
            leftSection={<PasswordIcon size={14} />}
            onClick={() => setConfirming({ user: u, action: 'reset' })}
          >
            Reset password
          </Menu.Item>
          {u.bannedAt ? (
            <Menu.Item
              leftSection={<BanIcon size={14} />}
              onClick={() => ban.mutate({ user: u, banned: false })}
            >
              Lift ban
            </Menu.Item>
          ) : (
            <Menu.Item
              {...dangerMenuItemProps}
              leftSection={<BanIcon size={14} />}
              onClick={() => setConfirming({ user: u, action: 'ban' })}
            >
              Ban
            </Menu.Item>
          )}
        </Menu.Dropdown>
      </Menu>
    )

  return (
    <Stack gap="xs">
      <Group justify="space-between">
        <Title order={3} size="h4">
          Accounts
        </Title>
        <TextInput
          size="xs"
          placeholder="Search email or username"
          aria-label="Search accounts"
          leftSection={<SearchIcon size={14} />}
          value={search}
          onChange={(e) => {
            void setSearch(e.currentTarget.value)
            void setPage(null)
          }}
          w={260}
        />
      </Group>
      <ErrorAlert
        error={latestError(ban, resetPassword)}
        withCloseButton
        onClose={() => {
          ban.reset()
          resetPassword.reset()
        }}
      />
      <ResponsiveDataTable<AdminUser>
        renderCard={(u) => (
          <Stack gap={4}>
            <Group gap="xs" justify="space-between" wrap="nowrap">
              {nameCell(u)}
              {actionsCell(u)}
            </Group>
            <Text size="xs" c="dimmed" truncate>
              {u.email}
            </Text>
            <Text size="xs" c="dimmed">
              joined {new Date(u.createdAt).toLocaleDateString()} · seen{' '}
              {u.lastSeenAt ? timeAgo(u.lastSeenAt) : 'never'} · {u.tricks} tricks · {u.logs} logs
            </Text>
          </Stack>
        )}
        withTableBorder
        highlightOnHover
        fetching={usersQuery.isFetching}
        minHeight={users.length ? undefined : 150}
        records={users.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)}
        totalRecords={users.length}
        recordsPerPage={PAGE_SIZE}
        page={currentPage}
        onPageChange={(p) => void setPage(p)}
        noRecordsText="No matching accounts"
        columns={[
          {
            accessor: 'username',
            render: nameCell,
          },
          { accessor: 'email' },
          {
            accessor: 'createdAt',
            title: 'Joined',
            render: (u) => new Date(u.createdAt).toLocaleDateString(),
          },
          {
            accessor: 'lastSeenAt',
            title: 'Last seen',
            render: (u) => (u.lastSeenAt ? timeAgo(u.lastSeenAt) : 'never'),
          },
          { accessor: 'tricks', textAlign: 'right' },
          { accessor: 'logs', title: 'Practice logs', textAlign: 'right' },
          {
            accessor: 'actions',
            title: <VisuallyHidden>Actions</VisuallyHidden>,
            textAlign: 'right',
            render: actionsCell,
          },
        ]}
      />
      <Modal
        opened={confirming !== null}
        onClose={() => setConfirming(null)}
        title={confirming?.action === 'ban' ? 'Ban this account?' : 'Reset this password?'}
      >
        {confirming ? (
          <Stack gap="sm">
            <Text size="sm">
              {confirming.action === 'ban'
                ? `${confirming.user.username} is logged out everywhere and can't log in again until the ban is lifted. Their data stays.`
                : `${confirming.user.username} gets a new random password, shown to you once, and is logged out everywhere.`}
            </Text>
            <Group justify="flex-end">
              <Button variant="default" onClick={() => setConfirming(null)}>
                Cancel
              </Button>
              <Button
                color={confirming.action === 'ban' ? dangerColor : undefined}
                loading={ban.isPending || resetPassword.isPending}
                onClick={() =>
                  confirming.action === 'ban'
                    ? ban.mutate({ user: confirming.user, banned: true })
                    : resetPassword.mutate(confirming.user)
                }
              >
                {confirming.action === 'ban' ? 'Ban' : 'Reset password'}
              </Button>
            </Group>
          </Stack>
        ) : null}
      </Modal>
      <NewPasswordModal
        user={reset?.user ?? null}
        password={reset?.password ?? null}
        onClose={() => setReset(null)}
      />
    </Stack>
  )
}

/** Who sent a message: their account, the address they left, or nobody we know. */
function sender(f: AdminFeedback): string {
  if (f.username) return `${f.username} (${f.userEmail})`
  return f.email ?? 'anonymous'
}

/** What people sent from the feedback form, the open messages first to handle. */
function Feedback() {
  const queryClient = useQueryClient()
  const [showResolved, setShowResolved] = useState(false)
  const feedbackQuery = useQuery(adminQueries.feedback(showResolved))
  const resolve = useMutation({
    mutationFn: ({ id, resolved }: { id: string; resolved: boolean }) =>
      setFeedbackResolved(id, resolved),
    meta: { errorTitle: 'Could not change the message' },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: adminQueries.all() }),
  })
  const feedback = feedbackQuery.data ?? []

  return (
    <Stack gap="xs">
      <Group justify="space-between">
        <Title order={3} size="h4">
          Feedback
        </Title>
        <Switch
          label="Show resolved"
          checked={showResolved}
          onChange={(e) => setShowResolved(e.currentTarget.checked)}
        />
      </Group>
      <ErrorAlert error={feedbackQuery.error} />
      {feedbackQuery.isSuccess && feedback.length === 0 ? (
        <Text size="sm" c="dimmed">
          {showResolved ? 'No feedback yet.' : 'Nothing open: every message is resolved.'}
        </Text>
      ) : null}
      {feedback.map((f) => (
        // A resolved message sits on a gray card rather than fading: faded
        // text falls short of 4.5:1.
        <Paper
          key={f.id}
          p="sm"
          radius="md"
          bg={f.resolvedAt ? 'var(--mantine-color-default-hover)' : undefined}
        >
          <Stack gap={6}>
            <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {f.message}
            </Text>
            <Group justify="space-between" wrap="nowrap" align="flex-end">
              <Text size="xs" c="dimmed" title={f.userAgent}>
                {sender(f)} ·{' '}
                {f.trickId ? (
                  <Anchor component={Link} to={trickHref(f.trickId)} size="xs" underline="always">
                    Open reported trick
                  </Anchor>
                ) : (
                  `from ${f.page || 'an unknown page'}`
                )}{' '}
                · {timeAgo(f.createdAt)}
                {f.resolvedAt ? ` · resolved ${timeAgo(f.resolvedAt)}` : ''}
              </Text>
              <Button
                size="compact-xs"
                variant="default"
                style={{ flexShrink: 0 }}
                leftSection={f.resolvedAt ? <UndoIcon size={12} /> : <DoneIcon size={12} />}
                loading={resolve.isPending && resolve.variables?.id === f.id}
                onClick={() => resolve.mutate({ id: f.id, resolved: !f.resolvedAt })}
              >
                {f.resolvedAt ? 'Reopen' : 'Resolve'}
              </Button>
            </Group>
          </Stack>
        </Paper>
      ))}
    </Stack>
  )
}

/**
 * The admin panel: account statistics, feedback, announcements, and
 * actions on accounts.
 * Only for admins; the API refuses everyone else too.
 */
export default function AdminPage() {
  const meQuery = useCurrentUser()
  const me = meQuery.data
  if (meQuery.isLoading) return null
  if (!me?.isAdmin) {
    return (
      <Alert color={neutralColor} title="Admins only" maw={480}>
        This page is only for admins.
      </Alert>
    )
  }
  return (
    <Stack gap="lg">
      <Group gap="xs">
        <AdminIcon size={28} />
        <Title order={2}>Admin</Title>
      </Group>
      <Stats />
      <Feedback />
      <AdminAnnouncements />
      <Users selfId={me.id} />
    </Stack>
  )
}
