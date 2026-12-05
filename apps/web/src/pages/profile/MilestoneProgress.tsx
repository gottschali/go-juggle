import { Group, SimpleGrid, Stack, Text, Title } from '@mantine/core'
import type { Achievement, AchievementCandidate } from '../../api/achievements'
import { formatDuration } from '../../lib/duration'

type Journey = NonNullable<AchievementCandidate['journey']>
const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })
const checkpointDate = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

function elapsed(start: string, end: string) {
  const seconds = (Date.parse(end) - Date.parse(start)) / 1000
  if (seconds < 0) return 'Reached before this date'
  if (seconds < 60) return 'Under a minute'
  const days = Math.floor(seconds / 86400)
  if (days > 0) return `${days.toLocaleString()} ${days === 1 ? 'day' : 'days'}`
  return formatDuration(Math.floor(seconds / 60) * 60)
}

function MilestoneDetail({ label, children }: { label: string; children: string }) {
  return (
    <Stack gap={2}>
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text size="sm" fw={600}>
        {children}
      </Text>
    </Stack>
  )
}

export function MilestoneProgress({
  milestone,
  journey,
}: {
  milestone: Achievement
  journey: Journey
}) {
  const start = journey.milestoneSetAt ?? journey.goalAddedAt
  const format = (value: number) =>
    milestone.metric === 'duration'
      ? formatDuration(value)
      : `${value.toLocaleString(undefined, { maximumFractionDigits: 1 })} ${value === 1 ? 'catch' : 'catches'}`
  const count = journey.attempts
  return (
    <Stack gap="xs">
      <SimpleGrid cols={3} spacing="xs">
        <MilestoneDetail label={journey.milestoneSetAt ? 'Milestone set' : 'Goal added'}>
          {date.format(new Date(start))}
        </MilestoneDetail>
        <MilestoneDetail label="Reached">
          {date.format(new Date(journey.reachedAt))}
        </MilestoneDetail>
        <MilestoneDetail label="Time to reach">{elapsed(start, journey.reachedAt)}</MilestoneDetail>
      </SimpleGrid>
      {(count > 0 || journey.before != null) && (
        <Stack gap={4}>
          <Group justify="space-between" gap="xs">
            <Title order={4} size="sm">
              Practice along the way
            </Title>
            {count > 0 && (
              <Text size="xs" c="dimmed">
                {count.toLocaleString()} logged {count === 1 ? 'attempt' : 'attempts'}
              </Text>
            )}
          </Group>
          {journey.before != null && (
            <Group justify="space-between" gap="xs">
              <Text size="xs" c="dimmed">
                Starting progress
              </Text>
              <Text size="sm" fw={600}>
                {format(journey.before)}
              </Text>
            </Group>
          )}
          {journey.checkpoints.map((point, index) => (
            <Group key={index} justify="space-between" gap="xs">
              <Text size="xs" c="dimmed">
                {checkpointDate.format(new Date(point.at))}
              </Text>
              <Text size="sm" fw={600}>
                {format(point.value)}
              </Text>
            </Group>
          ))}
        </Stack>
      )}
    </Stack>
  )
}
