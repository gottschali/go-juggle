import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Code,
  CopyButton,
  Group,
  Menu,
  Modal,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { DataTable } from 'mantine-datatable'
import { useMemo, useState } from 'react'
import {
  fetchAdminStats,
  fetchAdminUsers,
  resetUserPassword,
  setUserBanned,
  type AdminUser,
} from '../api/admin'
import { errorMessage } from '../api/auth'
import { TimeBarChart } from '../components/charts/TimeBarChart'
import { useCurrentUser } from '../hooks/useCurrentUser'
import {
  AdminIcon,
  BanIcon,
  CopyIcon,
  DoneIcon,
  MoreIcon,
  PasswordIcon,
  SearchIcon,
} from '../icons'
import { timeAgo } from '../lib/relativeTime'
import { dangerColor, neutralColor } from '../colors'

/** A headline number with its label. */
function StatTile({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <Paper withBorder p="sm" radius="md">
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
  const statsQuery = useQuery({ queryKey: ['admin-stats'], queryFn: fetchAdminStats })
  const signups = useMemo(
    () => (statsQuery.data?.signups ?? []).map((w) => ({ t: new Date(w.week), value: w.signups })),
    [statsQuery.data],
  )
  const stats = statsQuery.data
  if (statsQuery.error) {
    return (
      <Alert color={dangerColor} title="Unable to load statistics">
        {(statsQuery.error as Error).message}
      </Alert>
    )
  }
  if (!stats) return null
  return (
    <Stack gap="md">
      <SimpleGrid cols={{ base: 2, sm: 4, md: 7 }} spacing="sm">
        <StatTile label="Accounts" value={stats.users} />
        <StatTile label="New this week" value={stats.newWeek} />
        <StatTile
          label="Active today"
          value={stats.activeDay}
          hint="used the app in the last 24 hours"
        />
        <StatTile label="Active this week" value={stats.activeWeek} hint="in the last 7 days" />
        <StatTile label="Active this month" value={stats.activeMonth} hint="in the last 30 days" />
        <StatTile label="Banned" value={stats.banned} />
        <StatTile label="Want news emails" value={stats.newsEmails} />
      </SimpleGrid>
      <Paper withBorder p="md" radius="md">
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
                <ActionIcon variant="subtle" onClick={copy} aria-label="Copy password">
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
  const [search, setSearch] = useState('')
  const [debounced] = useDebouncedValue(search.trim(), 300)
  const usersQuery = useQuery({
    queryKey: ['admin-users', debounced],
    queryFn: () => fetchAdminUsers(debounced),
  })
  const [error, setError] = useState<string | null>(null)
  const [reset, setReset] = useState<{ user: AdminUser; password: string } | null>(null)
  const [confirming, setConfirming] = useState<{ user: AdminUser; action: 'ban' | 'reset' } | null>(
    null,
  )
  const [page, setPage] = useState(1)
  const users = usersQuery.data ?? []
  const lastPage = Math.max(1, Math.ceil(users.length / PAGE_SIZE))
  const currentPage = Math.min(page, lastPage)

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-users'] })
    queryClient.invalidateQueries({ queryKey: ['admin-stats'] })
  }
  const ban = useMutation({
    mutationFn: ({ user, banned }: { user: AdminUser; banned: boolean }) =>
      setUserBanned(user.id, banned),
    onSuccess: () => {
      setError(null)
      setConfirming(null)
      refresh()
    },
    onError: async (err) => setError(await errorMessage(err)),
  })
  const resetPassword = useMutation({
    mutationFn: async (user: AdminUser) => ({ user, password: await resetUserPassword(user.id) }),
    onSuccess: (result) => {
      setError(null)
      setConfirming(null)
      setReset(result)
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  return (
    <Stack gap="xs">
      <Group justify="space-between">
        <Title order={4}>Accounts</Title>
        <TextInput
          size="xs"
          placeholder="Search email or username"
          aria-label="Search accounts"
          leftSection={<SearchIcon size={14} />}
          value={search}
          onChange={(e) => {
            setSearch(e.currentTarget.value)
            setPage(1)
          }}
          w={260}
        />
      </Group>
      {error ? (
        <Alert color={dangerColor} withCloseButton onClose={() => setError(null)}>
          {error}
        </Alert>
      ) : null}
      <DataTable<AdminUser>
        withTableBorder
        highlightOnHover
        fetching={usersQuery.isFetching}
        minHeight={users.length ? undefined : 150}
        records={users.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)}
        totalRecords={users.length}
        recordsPerPage={PAGE_SIZE}
        page={currentPage}
        onPageChange={setPage}
        noRecordsText="No matching accounts"
        columns={[
          {
            accessor: 'username',
            render: (u) => (
              <Group gap={6} wrap="nowrap">
                <Text size="sm" fw={500}>
                  {u.username}
                </Text>
                {u.isAdmin ? (
                  <Badge size="xs" variant="light" leftSection={<AdminIcon size={10} />}>
                    Admin
                  </Badge>
                ) : null}
                {u.bannedAt ? (
                  <Badge size="xs" color={dangerColor} variant="light">
                    Banned
                  </Badge>
                ) : null}
              </Group>
            ),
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
            title: '',
            textAlign: 'right',
            render: (u) =>
              u.id === selfId ? null : (
                <Menu position="bottom-end" shadow="md">
                  <Menu.Target>
                    <ActionIcon
                      variant="subtle"
                      color={neutralColor}
                      aria-label={`Actions for ${u.username}`}
                    >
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
                        color={dangerColor}
                        leftSection={<BanIcon size={14} />}
                        onClick={() => setConfirming({ user: u, action: 'ban' })}
                      >
                        Ban
                      </Menu.Item>
                    )}
                  </Menu.Dropdown>
                </Menu>
              ),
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

/**
 * The admin panel: account statistics and actions on accounts. Only for
 * admins; the API refuses everyone else too.
 */
export function AdminPage() {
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
      <Users selfId={me.id} />
    </Stack>
  )
}
