import { Badge, Chip, Group, SegmentedControl, Text, Tooltip } from '@mantine/core'
import { HandSideIcon } from '../icons'
import { sideLabel, type HandRequirement, type HandSide } from '../lib/handSide'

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

/** Selects the hands that must meet a target. With neither selected, all logs count. */
export function HandRequirementPicker({
  value,
  onChange,
}: {
  value: HandRequirement | ''
  onChange: (side: HandRequirement | '') => void
}) {
  const left = value === 'both' || value === 'left'
  const right = value === 'both' || value === 'right'
  const set = (left: boolean, right: boolean) => {
    onChange(left && right ? 'both' : left ? 'left' : right ? 'right' : '')
  }
  return (
    <Group gap="xs" role="group" aria-label="Hands required">
      <Chip size="xs" checked={left} onChange={(checked) => set(checked, right)}>
        <Group gap={4} wrap="nowrap">
          <HandSideMark side="left" />
          Left
        </Group>
      </Chip>
      <Chip size="xs" checked={right} onChange={(checked) => set(left, checked)}>
        <Group gap={4} wrap="nowrap">
          Right
          <HandSideMark side="right" />
        </Group>
      </Chip>
      <Text size="xs" c="dimmed" aria-live="polite">
        {value === 'both' ? 'Each hand separately' : value === '' ? 'All logs' : 'One hand only'}
      </Text>
    </Group>
  )
}
