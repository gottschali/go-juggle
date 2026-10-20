import { Badge, Group, SegmentedControl, Tooltip } from '@mantine/core'
import { HandSideIcon } from '../icons'
import { sideLabel, type HandSide } from '../lib/handSide'

/** A hand, mirrored for the left. */
export function HandSideMark({ side, size = 12 }: { side: HandSide; size?: number }) {
  return (
    <HandSideIcon
      size={size}
      aria-hidden
      style={side === 'left' ? { transform: 'scaleX(-1)' } : undefined}
    />
  )
}

/** A small "L"/"R" badge for a log's or goal's side. */
export function HandSideBadge({ side }: { side: HandSide }) {
  return (
    <Tooltip label={`${sideLabel(side)} side`}>
      <Badge
        size="xs"
        variant="light"
        leftSection={<HandSideMark side={side} size={10} />}
        aria-label={`${sideLabel(side)} side`}
      >
        {side === 'left' ? 'L' : 'R'}
      </Badge>
    </Tooltip>
  )
}

/**
 * Picks the side of a one-sided pattern: left, right, or unsaid (''),
 * the default.
 */
export function HandSidePicker({
  value,
  onChange,
  anyLabel = 'Any',
}: {
  value: HandSide | ''
  onChange: (side: HandSide | '') => void
  /**
   * What no side is called: "Any" for a log, which is simply not saying,
   * and "Either" for a goal or a bar, where the logs of both hands and
   * the untagged ones all count towards it.
   */
  anyLabel?: string
}) {
  return (
    <SegmentedControl
      size="xs"
      aria-label="Side"
      value={value}
      onChange={(v) => onChange(v as HandSide | '')}
      data={[
        { value: '', label: anyLabel },
        {
          value: 'left',
          label: (
            <Group gap={2} wrap="nowrap" justify="center">
              <HandSideMark side="left" /> L
            </Group>
          ),
        },
        {
          value: 'right',
          label: (
            <Group gap={2} wrap="nowrap" justify="center">
              R <HandSideMark side="right" />
            </Group>
          ),
        },
      ]}
    />
  )
}
