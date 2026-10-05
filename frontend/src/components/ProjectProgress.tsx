import { Group, Progress, Text, Tooltip } from '@mantine/core'

const pct = (f: number) => Math.round(f * 100)

/**
 * A project's two completion measures in one bar: the solid part is the
 * share of goals achieved, the lighter part on top of it how much closer
 * the unfinished goals have got.
 */
export function ProjectProgress({
  total,
  relative,
  size = 'md',
  withLabel = true,
}: {
  total: number
  relative: number
  size?: 'sm' | 'md' | 'lg'
  withLabel?: boolean
}) {
  const extra = Math.max(0, relative - total)
  return (
    <div>
      <Progress.Root size={size}>
        <Tooltip label={`${pct(total)}% of goals achieved`}>
          <Progress.Section value={total * 100} color="teal" />
        </Tooltip>
        <Tooltip label={`${pct(relative)}% of the way, counting progress on open goals`}>
          <Progress.Section value={extra * 100} color="teal.3" />
        </Tooltip>
      </Progress.Root>
      {withLabel ? (
        <Group gap="md" mt={4}>
          <Text size="xs" c="dimmed">
            <Text span fw={700} c="teal">
              {pct(total)}%
            </Text>{' '}
            complete
          </Text>
          <Text size="xs" c="dimmed">
            <Text span fw={700} c="teal.5">
              {pct(relative)}%
            </Text>{' '}
            of the way
          </Text>
        </Group>
      ) : null}
    </div>
  )
}
