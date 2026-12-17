import { Button, Group, Paper, Stack, Text, Textarea, TextInput, Title } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import {
  adminQueries,
  createAnnouncement,
  deleteAnnouncement,
  type AdminAnnouncement,
} from '../api/admin'
import { announcementQueries } from '../api/announcements'
import { ErrorAlert } from './ErrorAlert'
import { achievedColor, neutralColor, plannedColor } from '../colors'
import { AddIcon, DeleteIcon } from '../icons'
import { relativeTime } from '../lib/relativeTime'
import { uuidv7 } from '../lib/uuid'
import { DeleteConfirmModal } from './DeleteConfirmModal'
import { StatusMark } from './StatusMark'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'
import { noun } from '../lib/noun'

type Status = 'scheduled' | 'live' | 'expired'

function statusOf(a: AdminAnnouncement, now = Date.now()): Status {
  if (new Date(a.publishAt).getTime() > now) return 'scheduled'
  if (a.expiresAt && new Date(a.expiresAt).getTime() <= now) return 'expired'
  return 'live'
}

const statusMark: Record<Status, { label: string; color: string }> = {
  scheduled: {
    get label() {
      return i18next.t('admin.announcements.scheduled')
    },
    color: plannedColor,
  },
  live: {
    get label() {
      return i18next.t('common.live')
    },
    color: achievedColor,
  },
  expired: {
    get label() {
      return i18next.t('admin.announcements.expired')
    },
    color: neutralColor,
  },
}

/** A datetime-local input's value (local time, no zone) as an ISO time, or none when empty. */
const isoFromLocal = (value: string): string | undefined =>
  value ? new Date(value).toISOString() : undefined

/** Writes an announcement: shown to everyone from its publish time, now if left empty. */
function NewAnnouncementForm() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [link, setLink] = useState('')
  const [publishAt, setPublishAt] = useState('')
  const [expiresAt, setExpiresAt] = useState('')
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
      setTitle('')
      setBody('')
      setLink('')
      setPublishAt('')
      setExpiresAt('')
      void queryClient.invalidateQueries({ queryKey: adminQueries.all() })
      void queryClient.invalidateQueries({ queryKey: announcementQueries.all() })
    },
    // Beside the form, which keeps what was typed for another try.
    meta: { showsError: true },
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
            label={t('common.title')}
            required
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.currentTarget.value)}
          />
          <Textarea
            label={t('admin.announcements.text')}
            autosize
            minRows={2}
            maxLength={2000}
            value={body}
            onChange={(e) => setBody(e.currentTarget.value)}
          />
          <TextInput
            label={noun('link', 1, 'title')}
            description={t('admin.announcements.whereReadGoes')}
            maxLength={500}
            value={link}
            onChange={(e) => setLink(e.currentTarget.value)}
          />
          <Group grow align="flex-start">
            <TextInput
              type="datetime-local"
              label={t('admin.announcements.publish')}
              description={t('admin.announcements.emptyNow')}
              value={publishAt}
              onChange={(e) => setPublishAt(e.currentTarget.value)}
            />
            <TextInput
              type="datetime-local"
              label={t('admin.announcements.expires')}
              description={t('admin.announcements.emptyNever')}
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.currentTarget.value)}
            />
          </Group>
          <ErrorAlert error={create.error} title={t('admin.announcements.announceFailed')} />
          <Group justify="flex-end">
            <Button
              type="submit"
              leftSection={<AddIcon size={14} />}
              loading={create.isPending}
              disabled={title.trim() === ''}
            >
              {publishAt ? t('admin.announcements.schedule') : t('admin.announcements.announce')}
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
  const { t } = useTranslation()
  const status = statusOf(a)
  const shows =
    status === 'scheduled'
      ? t('admin.announcements.showsRelativeTime', {
          relativeTime: relativeTime(a.publishAt),
        })
      : t('admin.announcements.publishedRelativeTime', {
          relativeTime: relativeTime(a.publishAt),
        })
  const ends = a.expiresAt
    ? status === 'expired'
      ? t('admin.announcements.expiredWhen', { relativeTime: relativeTime(a.expiresAt) })
      : t('admin.announcements.expiresWhen', { relativeTime: relativeTime(a.expiresAt) })
    : null
  return (
    <Paper p="sm" radius="md">
      <Stack gap={6}>
        <Group justify="space-between" wrap="nowrap" align="flex-start">
          <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
            <StatusMark color={statusMark[status].color}>{statusMark[status].label}</StatusMark>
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
            {t('admin.announcements.withdraw')}
          </Button>
        </Group>
        {a.body ? (
          <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {a.body}
          </Text>
        ) : null}
        <Text size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
          {[
            a.author ?? t('admin.announcements.formerAdmin'),
            shows,
            ends,
            t('admin.announcements.dismissedBy', { dismissals: a.dismissals }),
            a.link && t('admin.announcements.linksTo', { link: a.link }),
          ]
            .filter(Boolean)
            .join(' · ')}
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
  const { t } = useTranslation()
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
        {t('common.announcements')}
      </Title>
      <NewAnnouncementForm />
      <ErrorAlert error={announcementsQuery.error} />
      {announcementsQuery.isSuccess && announcements.length === 0 ? (
        <Text size="sm" c="dimmed">
          {t('admin.announcements.nothingAnnouncedYet')}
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
          &ldquo;{withdrawing?.title}
          {t('admin.announcements.stopsShowingEveryone')}
        </Text>
      </DeleteConfirmModal>
    </Stack>
  )
}
