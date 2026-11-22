import { Group, Progress, Text, Tooltip } from '@mantine/core'
import type { ReactNode } from 'react'
import { achievedColor, partialColor, partialTextColor } from '../colors'

const pct = (f: number) => Math.round(f * 100)

/**
 * The two completion measures of a set of goals (a list's) in one bar:
 * the solid part is the share of goals achieved, the lighter part on top
 * of it how much closer the unfinished goals have got.
 */
export function CompletionProgress({
  total,
  relative,
  size = 'md',
  withLabel = true,
  note,
  noun = 'goals',
}: {
  total: number
  relative: number
  size?: 'sm' | 'md' | 'lg'
  withLabel?: boolean
  /** More to say on the labels' line, such as how many goals are achieved. */
  note?: ReactNode
  /** What is counted, in the tooltips and for a screen reader: goals for a list, entries for a plan. */
  noun?: string
}) {
  const extra = Math.max(0, relative - total)
  return (
    <div>
      <Progress.Root size={size}>
        <Tooltip label={`${pct(total)}% of ${noun} achieved`}>
          <Progress.Section
            value={total * 100}
            color={achievedColor}
            aria-label={`${noun} achieved`}
          />
        </Tooltip>
        <Tooltip label={`${pct(relative)}% of the way, counting progress on open ${noun}`}>
          <Progress.Section
            value={extra * 100}
            color={partialColor}
            aria-label={`Progress on open ${noun}`}
          />
        </Tooltip>
      </Progress.Root>
      {withLabel ? (
        <Group gap="sm" mt={4}>
          <Text size="xs" c="dimmed">
            <Text span fw={700} c={achievedColor}>
              {pct(total)}%
            </Text>{' '}
            complete
          </Text>
          <Text size="xs" c="dimmed">
            <Text span fw={700} c={partialTextColor}>
              {pct(relative)}%
            </Text>{' '}
            of the way
          </Text>
          {note}
        </Group>
      ) : null}
    </div>
  )
}
