import { Group, Loader, Paper, Stack, Text } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { fetchActivity, isoDate } from '../api/stats'
import { formatDuration } from '../lib/duration'
import { ActivityHeatmap } from './ActivityHeatmap'
import { PracticeStreak } from './PracticeStreak'

/** The last year of practice as a calendar, with the current streak. */
export function PracticeActivity() {
  const [end] = useState(() => new Date())
  const start = new Date(end.getFullYear() - 1, end.getMonth(), end.getDate() - 7)
  const activityQuery = useQuery({
    queryKey: ['activity', isoDate(end)],
    queryFn: () => fetchActivity(start, end),
  })
  const activity = activityQuery.data
  if (activityQuery.isLoading) return <Loader size="sm" />
  if (!activity) return null
  const practiced = activity.days.reduce((sum, d) => sum + d.seconds, 0)
  return (
    <Stack gap="sm">
      <PracticeStreak streak={activity.streak} />
      <Paper withBorder p="md" radius="md">
        <Stack gap="xs">
          <Group justify="space-between">
            <Text fw={500}>Activity</Text>
            <Text size="xs" c="dimmed">
              {activity.days.length} practice days, {formatDuration(practiced)} in the last year
            </Text>
          </Group>
          <ActivityHeatmap days={activity.days} achievements={activity.achievements} end={end} />
        </Stack>
      </Paper>
    </Stack>
  )
}
