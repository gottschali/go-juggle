import { Center, Group, Loader, Paper, Stack, Text } from '@mantine/core'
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
  // The calendar's room, so what is below it doesn't move once it is here.
  if (activityQuery.isLoading) {
    return (
      <Center mih={{ base: 276, sm: 222 }}>
        <Loader />
      </Center>
    )
  }
  if (!activity) return null
  const practiced = activity.days.reduce((sum, d) => sum + d.seconds, 0)
  return (
    <Paper p="md" radius="md">
      <Stack gap="xs">
        <Group justify="space-between">
          <Group gap="lg">
            <Text fw={500}>{t('practice.activity')}</Text>
            <PracticeStreak streak={activity.streak} />
          </Group>
          <Text size="xs" c="dimmed">
            {t('practice.lengthPracticeDays', {
              length: activity.days.length,
              practiced: formatDuration(practiced),
            })}
          </Text>
        </Group>
        <ActivityHeatmap days={activity.days} achievements={activity.achievements} end={end} />
      </Stack>
    </Paper>
  )
}
