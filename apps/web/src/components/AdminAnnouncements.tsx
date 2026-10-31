import {
  Alert,
  Badge,
  Button,
  Group,
  Paper,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import {
  adminQueries,
  createAnnouncement,
  deleteAnnouncement,
  type AdminAnnouncement,
} from '../api/admin'
import { announcementQueries } from '../api/announcements'
import { errorMessage } from '../api/auth'
import { achievedColor, dangerColor, neutralColor, plannedColor } from '../colors'
import { AddIcon, DeleteIcon } from '../icons'
import { relativeTime } from '../lib/relativeTime'
import { uuidv7 } from '../lib/uuid'
import { DeleteConfirmModal } from './DeleteConfirmModal'

type Status = 'scheduled' | 'live' | 'expired'

function statusOf(a: AdminAnnouncement, now = Date.now()): Status {
  if (new Date(a.publishAt).getTime() > now) return 'scheduled'
  if (a.expiresAt && new Date(a.expiresAt).getTime() <= now) return 'expired'
  return 'live'
}

const statusBadge: Record<Status, { label: string; color: string }> = {
  scheduled: { label: 'Scheduled', color: plannedColor },
  live: { label: 'Live', color: achievedColor },
  expired: { label: 'Expired', color: neutralColor },
}

/** A datetime-local input's value (local time, no zone) as an ISO time, or none when empty. */
const isoFromLocal = (value: string): string | undefined =>
  value ? new Date(value).toISOString() : undefined

/** Writes an announcement: shown to everyone from its publish time, now if left empty. */
function NewAnnouncementForm() {
  const queryClient = useQueryClient()
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [link, setLink] = useState('')
  const [publishAt, setPublishAt] = useState('')
  const [expiresAt, setExpiresAt] = useState('')
  const [error, setError] = useState<string | null>(null)
  const create = useMutation({
    mutationFn: () =>
      createAnnouncement({
        id: uuidv7(),
        title: title.trim(),
        body: body.trim(),
        link: link.trim() || undefined,
        publishAt: isoFromLocal(publishAt),
        expiresAt: isoFromLocal(expiresAt),
      }),
    onSuccess: () => {
      setError(null)
      setTitle('')
      setBody('')
      setLink('')
      setPublishAt('')
      setExpiresAt('')
      void queryClient.invalidateQueries({ queryKey: adminQueries.all() })
      void queryClient.invalidateQueries({ queryKey: announcementQueries.all() })
    },
    // Beside the form, which keeps what was typed for another try.
    onError: async (err) => setError(await errorMessage(err)),
  })

  return (
    <Paper p="sm" radius="md">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          create.mutate()
        }}
      >
        <Stack gap="xs">
          <TextInput
            label="Title"
            required
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.currentTarget.value)}
          />
          <Textarea
            label="Text"
            autosize
            minRows={2}
            maxLength={2000}
            value={body}
            onChange={(e) => setBody(e.currentTarget.value)}
          />
          <TextInput
            label="Link"
            description="Where Read more goes: a page of the app (/changelog) or an https:// address"
            maxLength={500}
            value={link}
            onChange={(e) => setLink(e.currentTarget.value)}
          />
          <Group grow align="flex-start">
            <TextInput
              type="datetime-local"
              label="Publish at"
              description="Empty: now"
              value={publishAt}
              onChange={(e) => setPublishAt(e.currentTarget.value)}
            />
            <TextInput
              type="datetime-local"
              label="Expires at"
              description="Empty: never"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.currentTarget.value)}
            />
          </Group>
          {error ? (
            <Alert color={dangerColor} title="Could not announce it">
              {error}
            </Alert>
          ) : null}
          <Group justify="flex-end">
            <Button
              type="submit"
              leftSection={<AddIcon size={14} />}
              loading={create.isPending}
              disabled={title.trim() === ''}
            >
              {publishAt ? 'Schedule' : 'Announce'}
            </Button>
          </Group>
        </Stack>
      </form>
    </Paper>
  )
}

/** One announcement in the admin's list: when it shows, who wrote it, how many dismissed it. */
function AnnouncementRow({
  announcement: a,
  onWithdraw,
}: {
  announcement: AdminAnnouncement
  onWithdraw: () => void
}) {
  const status = statusOf(a)
  const shows =
    status === 'scheduled'
      ? `shows ${relativeTime(a.publishAt)}`
      : `published ${relativeTime(a.publishAt)}`
  const ends = a.expiresAt
    ? ` · ${status === 'expired' ? 'expired' : 'expires'} ${relativeTime(a.expiresAt)}`
    : ''
  return (
    <Paper p="sm" radius="md">
      <Stack gap={6}>
        <Group justify="space-between" wrap="nowrap" align="flex-start">
          <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
            <Badge size="sm" color={statusBadge[status].color} style={{ flexShrink: 0 }}>
              {statusBadge[status].label}
            </Badge>
            <Text size="sm" fw={600} style={{ overflowWrap: 'anywhere' }}>
              {a.title}
            </Text>
          </Group>
          <Button
            size="compact-xs"
            variant="default"
            style={{ flexShrink: 0 }}
            leftSection={<DeleteIcon size={12} />}
            onClick={onWithdraw}
          >
            Withdraw
          </Button>
        </Group>
        {a.body ? (
          <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {a.body}
          </Text>
        ) : null}
        <Text size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
          {a.author ?? 'a former admin'} · {shows}
          {ends} · dismissed by {a.dismissals}
          {a.link ? ` · links to ${a.link}` : ''}
        </Text>
      </Stack>
    </Paper>
  )
}

/**
 * The admin page's announcements (#225): news for everyone using the app,
 * written here and shown in the header's notifications from its publish
 * time until it expires or each reader dismisses it.
 */
export function AdminAnnouncements() {
  const queryClient = useQueryClient()
  const announcementsQuery = useQuery(adminQueries.announcements())
  const [withdrawing, setWithdrawing] = useState<AdminAnnouncement | null>(null)
  const withdraw = useMutation({
    mutationFn: deleteAnnouncement,
    // The confirmation shows a failure (it awaits mutateAsync).
    meta: { showsError: true },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminQueries.all() })
      void queryClient.invalidateQueries({ queryKey: announcementQueries.all() })
    },
  })
  const announcements = announcementsQuery.data ?? []

  return (
    <Stack gap="xs">
      <Title order={3} size="h4">
        Announcements
      </Title>
      <NewAnnouncementForm />
      {announcementsQuery.error ? (
        <Alert color={dangerColor}>{(announcementsQuery.error as Error).message}</Alert>
      ) : null}
      {announcementsQuery.isSuccess && announcements.length === 0 ? (
        <Text size="sm" c="dimmed">
          Nothing announced yet.
        </Text>
      ) : null}
      {announcements.map((a) => (
        <AnnouncementRow key={a.id} announcement={a} onWithdraw={() => setWithdrawing(a)} />
      ))}
      <DeleteConfirmModal
        opened={withdrawing !== null}
        onClose={() => setWithdrawing(null)}
        what="this announcement"
        onConfirm={() => withdraw.mutateAsync(withdrawing!.id)}
      >
        <Text size="sm">
          &ldquo;{withdrawing?.title}&rdquo; stops showing to everyone, including those who have not
          seen it yet.
        </Text>
      </DeleteConfirmModal>
    </Stack>
  )
}
