import { Alert, Anchor, Button, Group, Stack, Text, TextInput } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { ErrorAlert } from './ErrorAlert'
import { profileQueries } from '../api/profile'
import { statsQueries } from '../api/stats'
import { practiceQueries, updatePracticeSessionTimes } from '../api/practice'
import type { PracticeSession } from '../api/types'
import { formatDuration } from '../lib/duration'
import {
  formatSessionDateTime,
  fromLocalInput,
  practicedSeconds,
  sessionTimesProblem,
  toLocalInput,
} from '../lib/practiceSession'
import { warningColor } from '../colors'
import { useTranslation } from 'react-i18next'

function TimesForm({ session, onDone }: { session: PracticeSession; onDone: () => void }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const initialStart = toLocalInput(session.startedAt)
  const initialEnd = session.endedAt ? toLocalInput(session.endedAt) : ''
  const [start, setStart] = useState(initialStart)
  const [end, setEnd] = useState(initialEnd)
  const [linkUrl, setLinkUrl] = useState(session.linkUrl ?? '')
  const [mapTag, setMapTag] = useState(session.mapTag ?? '')
  const ended = Boolean(session.endedAt)
  const startedAt = fromLocalInput(start === initialStart ? session.startedAt : start)
  const endedAt = fromLocalInput(end === initialEnd && session.endedAt ? session.endedAt : end)
  const problem = sessionTimesProblem(startedAt, ended ? endedAt : null)

  const save = useMutation({
    mutationFn: () =>
      updatePracticeSessionTimes(session.id, {
        startedAt: start === initialStart ? session.startedAt : startedAt.toISOString(),
        endedAt:
          session.endedAt && end !== initialEnd
            ? endedAt.toISOString()
            : (session.endedAt ?? undefined),
        linkUrl: linkUrl !== (session.linkUrl ?? '') ? linkUrl : undefined,
        mapTag: mapTag !== (session.mapTag ?? '') ? mapTag : undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: practiceQueries.sessions().queryKey })
      queryClient.invalidateQueries({ queryKey: statsQueries.allActivity() })
      queryClient.invalidateQueries({ queryKey: profileQueries.all() })
      onDone()
    },
    meta: { showsError: true },
  })

  return (
    <Stack gap="xs" maw={520}>
      <Group gap="xs" align="flex-start" grow>
        <TextInput
          type="datetime-local"
          size="xs"
          label={t('logs.started', 'Started')}
          value={start}
          onChange={(e) => setStart(e.currentTarget.value)}
        />
        {ended ? (
          <TextInput
            type="datetime-local"
            size="xs"
            label={t('logs.ended', 'Ended')}
            value={end}
            onChange={(e) => setEnd(e.currentTarget.value)}
          />
        ) : null}
      </Group>
      <TextInput
        label={t('logs.mapTag', 'Map tag')}
        maxLength={80}
        value={mapTag}
        onChange={(e) => setMapTag(e.currentTarget.value)}
      />
      <TextInput
        label={t('logs.photoOrVideoLink', 'Photo or video link')}
        description={t('logs.onlyYouCanSeeThisLink', 'Only you can see this link.')}
        type="url"
        maxLength={2048}
        value={linkUrl}
        onChange={(e) => setLinkUrl(e.currentTarget.value)}
      />
      {problem ? (
        <Alert color={warningColor} p="xs">
          <Text size="xs">{problem}</Text>
        </Alert>
      ) : null}
      <ErrorAlert error={save.error} title={t('shared.couldNotSave', 'Could not save')} compact />
      <Group gap="xs">
        <Button
          size="xs"
          onClick={() => save.mutate()}
          loading={save.isPending}
          disabled={problem !== null}
        >
          {t('common:save', 'Save')}
        </Button>
        <Button size="xs" variant="subtle" onClick={onDone}>
          {t('common:cancel', 'Cancel')}
        </Button>
      </Group>
    </Stack>
  )
}

/**
 * When an ended session ended and how long was practiced (the page's heading
 * has the start), turning into a form to correct the times afterwards (a
 * session forgotten running, started late, ...) while `editing`; the
 * session's Edit action starts it. The same form holds the private link and map tag.
 */
export function SessionTimesEditor({
  session,
  editing,
  onDone,
}: {
  session: PracticeSession
  editing: boolean
  onDone: () => void
}) {
  const { t } = useTranslation()
  if (editing) return <TimesForm session={session} onDone={onDone} />

  return (
    <Stack gap={4}>
      {session.endedAt && (
        <Text size="sm" c="dimmed">
          {t(
            'logs.endedAtPracticedSecondsPracticed',
            'Ended {{endedAt}}, {{practicedSeconds}} practiced',
            {
              endedAt: formatSessionDateTime(session.endedAt),
              practicedSeconds: formatDuration(practicedSeconds(session)),
            },
          )}
        </Text>
      )}
      {session.linkUrl && (
        <Anchor href={session.linkUrl} target="_blank" rel="noreferrer" size="sm">
          {t('logs.viewPhotoOrVideo', 'View photo or video')}
        </Anchor>
      )}
    </Stack>
  )
}
