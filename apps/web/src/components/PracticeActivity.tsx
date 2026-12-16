import { Group, Loader, Paper, Stack, Text } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { statsQueries } from '../api/stats'
import { formatDuration } from '../lib/duration'
import { ActivityHeatmap } from './ActivityHeatmap'
import { PracticeStreak } from './PracticeStreak'
import { useTranslation } from 'react-i18next'

/** The last year of practice as a calendar, with the current streak. */
export function PracticeActivity() {
  const { t } = useTranslation()
  const [end] = useState(() => new Date())
  const start = new Date(end.getFullYear() - 1, end.getMonth(), end.getDate() - 7)
  const activityQuery = useQuery(statsQueries.activity(start, end))
  const activity = activityQuery.data
  if (activityQuery.isLoading) return <Loader />
  if (!activity) return null
  const practiced = activity.days.reduce((sum, d) => sum + d.seconds, 0)
  return (
    <Stack gap="sm">
      <PracticeStreak streak={activity.streak} />
      <Paper p="md" radius="md">
        <Stack gap="xs">
          <Group justify="space-between">
            <Text fw={500}>{t('logs.activity', 'Activity')}</Text>
            <Text size="xs" c="dimmed">
              {t(
                'logs.lengthPracticeDaysPracticedInTheLastYear',
                '{{length}} practice days, {{practiced}} in the last year',
                { length: activity.days.length, practiced: formatDuration(practiced) },
              )}
            </Text>
          </Group>
          <ActivityHeatmap days={activity.days} achievements={activity.achievements} end={end} />
        </Stack>
      </Paper>
    </Stack>
  )
}
