import { Anchor, Button, Group, Stack, Table, Text } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ErrorAlert } from './ErrorAlert'
import { attachLogsToSession, practiceQueries } from '../api/practice'
import type { PracticeLog, PracticeSession } from '../api/types'
import { AddIcon } from '../icons'
import { formatLogValue } from '../lib/duration'
import { invalidatePracticeData } from '../lib/invalidate'
import { trickHref } from '../lib/routes'
import { HandSideLabel } from './HandSide'
import { useTranslation } from 'react-i18next'

/** Local midnight at the start of the day `from` falls on, and at the end of the day of `to`. */
function dayBounds(from: string, to: string): [string, string] {
  const start = new Date(from)
  start.setHours(0, 0, 0, 0)
  const end = new Date(to)
  end.setHours(24, 0, 0, 0)
  return [start.toISOString(), end.toISOString()]
}

/**
 * The logs made on a session's day(s) without any session, each with a
 * button that takes it into this one: for practice logged before the
 * session was started (#241). Renders nothing when there are none. The
 * session's own logs are listed by its detail page, not here.
 */
export function SessionlessLogs({
  session,
  trickNames,
}: {
  session: PracticeSession
  /** Names of the tricks the logs may be for, by id. */
  trickNames: Map<string, string>
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  // The day the session started through the day it ended, or today for a
  // running one. Taken once, so the key does not change on every render.
  const [[after, before]] = useState(() =>
    dayBounds(session.startedAt, session.endedAt ?? new Date().toISOString()),
  )
  const query = useQuery(practiceQueries.sessionlessLogs(after, before))

  const attach = useMutation({
    mutationFn: (logs: PracticeLog[]) =>
      attachLogsToSession(
        session.id,
        logs.map((l) => l.id),
      ),
    meta: { showsError: true },
    onSuccess: (_attached, logs) => {
      queryClient.invalidateQueries({ queryKey: practiceQueries.sessionLogs(session.id).queryKey })
      // The session's plan, stats and the log feed (this list among them)
      // all read the logs.
      for (const trickId of new Set(logs.map((l) => l.trickId))) {
        invalidatePracticeData(queryClient, trickId)
      }
    },
  })

  const logs = query.data ?? []
  if (logs.length === 0) return null
  const pending = attach.isPending ? attach.variables : []
  return (
    <Stack gap={4}>
      <Group justify="space-between" gap="xs">
        <Text size="sm" fw={500}>
          {t('logs.loggedWithoutASession', 'Logged without a session')}
        </Text>
        {logs.length > 1 ? (
          <Button
            size="xs"
            variant="light"
            leftSection={<AddIcon size={14} />}
            loading={attach.isPending && pending.length > 1}
            disabled={attach.isPending}
            onClick={() => attach.mutate(logs)}
          >
            {t('logs.addAllToThisSession', 'Add all to this session')}
          </Button>
        ) : null}
      </Group>
      <Text size="xs" c="dimmed">
        {t(
          'logs.practiceLoggedOnThisSessionsDayThatIsIn',
          "Practice logged on this session's day that is in no session, such as before it was started.",
        )}
      </Text>
      <ErrorAlert error={attach.error} compact />
      <Table verticalSpacing={4} highlightOnHover>
        <Table.Tbody>
          {logs.map((log) => {
            const name = trickNames.get(log.trickId) ?? 'view trick'
            return (
              <Table.Tr key={log.id}>
                <Table.Td w={90}>
                  <Text size="xs" c="dimmed">
                    {new Date(log.performedAt).toLocaleTimeString()}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <Anchor component={Link} to={trickHref(log.trickId)} size="sm">
                    {name}
                  </Anchor>
                </Table.Td>
                <Table.Td>
                  <Group gap={6} wrap="nowrap">
                    <Text size="sm">{formatLogValue(log)}</Text>
                    {log.side ? <HandSideLabel side={log.side} /> : null}
                  </Group>
                </Table.Td>
                <Table.Td w={1}>
                  <Button
                    size="compact-xs"
                    variant="subtle"
                    leftSection={<AddIcon size={12} />}
                    aria-label={t(
                      'logs.addTheNameLogToThisSession',
                      'Add the {{name}} log to this session',
                      { name },
                    )}
                    loading={pending.length === 1 && pending[0].id === log.id}
                    disabled={attach.isPending}
                    onClick={() => attach.mutate([log])}
                  >
                    {t('common:add', 'Add')}
                  </Button>
                </Table.Td>
              </Table.Tr>
            )
          })}
        </Table.Tbody>
      </Table>
    </Stack>
  )
}
