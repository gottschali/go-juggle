import { ActionIcon, Anchor, Group, Loader, Paper, Stack, Table, Text } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { practiceQueries } from '../api/practice'
import { ALL_TRICKS_LIMIT, trickLabel, trickQueries } from '../api/tricks'
import type { AchievedGoal, DayActivity } from '../api/types'
import { AchievedIcon, RemoveIcon } from '../icons'
import { goalSummary } from '../lib/goals'
import { formatDuration, formatLogValue } from '../lib/duration'
import { sessionHref, trickHref } from '../lib/routes'
import { HandSideLabel } from './HandSide'
import { activityAchievementColor } from '../colors'
import { MilestoneMark } from './MilestoneMark'
import { useTranslation } from 'react-i18next'
import { listParts } from '../lib/translationText'
import { noun, countOf } from '../lib/noun'

/** The most logs one day's details load. */
const DAY_LIMIT = 500

/**
 * One day of the activity calendar opened up: how long was juggled, the
 * goals achieved (milestones in bold, with their trophy), and every log of
 * the day, loaded only once the day is picked.
 */
export function ActivityDay({
  date,
  day,
  achievements,
  onClose,
}: {
  date: Date
  day: DayActivity | undefined
  achievements: AchievedGoal[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1)
  const logsQuery = useQuery({
    ...practiceQueries.logsBefore(next.toISOString(), DAY_LIMIT),
    enabled: Boolean(day && day.logs > 0),
  })
  const tricksQuery = useQuery(trickQueries.leastRecent(ALL_TRICKS_LIMIT))
  const tricks = new Map((tricksQuery.data ?? []).map((s) => [s.trick.id, s.trick]))
  const logs = (logsQuery.data ?? []).filter((l) => new Date(l.performedAt) >= start).reverse()

  const title = date.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
  return (
    <Paper p="sm" radius="md" data-testid="activity-day">
      <Stack gap="xs">
        <Group justify="space-between" wrap="nowrap">
          <div>
            <Text fw={500} size="sm">
              {title}
            </Text>
            <Text size="xs" c="dimmed">
              {listParts([
                day && day.seconds > 0
                  ? t('practice.activityDay.juggledSeconds', {
                      seconds: formatDuration(day.seconds),
                    })
                  : t('practice.activityDay.noTimeRecorded'),
                day && day.sessions > 0 && countOf('session', day.sessions),
              ])}
            </Text>
          </div>
          <ActionIcon aria-label={t('practice.activityDay.closeDay')} onClick={onClose}>
            <RemoveIcon size={14} />
          </ActionIcon>
        </Group>
        {achievements.length > 0 ? (
          <Stack gap={2} data-testid="activity-day-goals">
            {achievements.map(({ goal }) => (
              <Group key={goal.id} gap={6} wrap="nowrap">
                {goal.milestone ? (
                  <MilestoneMark />
                ) : (
                  <AchievedIcon
                    size={14}
                    color={activityAchievementColor}
                    style={{ flexShrink: 0 }}
                  />
                )}
                <Text size="sm" fw={goal.milestone ? 700 : undefined}>
                  <Anchor component={Link} to={trickHref(goal.trickId)}>
                    {goal.trick.name ?? goal.trick.siteswap ?? noun('trick', 1, 'title')}
                  </Anchor>
                  : {goalSummary(goal)}
                </Text>
              </Group>
            ))}
          </Stack>
        ) : null}
        {!day || day.logs === 0 ? (
          <Text size="sm" c="dimmed">
            {t('practice.activityDay.noLogsDay')}
          </Text>
        ) : logsQuery.isLoading ? (
          <Loader size="xs" />
        ) : (
          <Table verticalSpacing={2} withRowBorders={false}>
            <Table.Tbody>
              {logs.map((l) => {
                const trick = tricks.get(l.trickId)
                return (
                  <Table.Tr key={l.id}>
                    <Table.Td w={70}>
                      {l.sessionId ? (
                        <Anchor component={Link} to={sessionHref(l.sessionId)} size="xs" c="dimmed">
                          {new Date(l.performedAt).toLocaleTimeString([], { timeStyle: 'short' })}
                        </Anchor>
                      ) : (
                        <Text size="xs" c="dimmed">
                          {new Date(l.performedAt).toLocaleTimeString([], { timeStyle: 'short' })}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Anchor component={Link} to={trickHref(l.trickId)} size="sm">
                        {trick ? trickLabel(trick, l.prop) : noun('trick', 1, 'title')}
                      </Anchor>
                    </Table.Td>
                    <Table.Td>
                      <Group gap={6} wrap="nowrap">
                        <Text size="sm">{formatLogValue(l)}</Text>
                        {l.side ? <HandSideLabel side={l.side} /> : null}
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                )
              })}
            </Table.Tbody>
          </Table>
        )}
      </Stack>
    </Paper>
  )
}
