import { Group, Paper, Progress, Text } from '@mantine/core'
import type { CompletionStats } from '../lib/plzData'

interface PlzStatsProps {
  stats: CompletionStats
  /** How many entries are currently visible; shown when a filter narrows the list. */
  shown?: number
}

export function PlzStats({ stats, shown }: PlzStatsProps) {
  return (
    <Paper withBorder p="sm" radius="md">
      <Group justify="space-between" mb="xs" wrap="wrap">
        <Text size="sm">
          <Text span fw={600}>
            {stats.total}
          </Text>{' '}
          postal codes are valid siteswaps
          {shown !== undefined && shown !== stats.total ? (
            <Text span c="dimmed">
              {' '}
              ({shown} shown)
            </Text>
          ) : null}
        </Text>
        <Text size="sm" data-testid="plz-completion">
          <Text span fw={600}>
            {stats.done} / {stats.total}
          </Text>{' '}
          completed ({stats.percent}%)
        </Text>
      </Group>
      <Progress value={stats.percent} color="green" size="md" radius="xl" />
    </Paper>
  )
}
