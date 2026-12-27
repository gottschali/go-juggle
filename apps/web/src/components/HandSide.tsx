import { Chip, Group, SegmentedControl, Text, Tooltip } from '@mantine/core'
import { HandSideIcon } from '../icons'
import { sideLabel, type HandRequirement, type HandSide } from '../lib/handSide'
import { useTranslation } from 'react-i18next'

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

/** A small "L"/"R" with the hand, for a log's or goal's side. */
export function HandSideLabel({ side }: { side: HandSide }) {
  const { t } = useTranslation()
  return (
    <Tooltip label={t('practice.handSide.sideLabelSide', { sideLabel: sideLabel(side) })}>
      <Group
        gap={2}
        wrap="nowrap"
        c="dimmed"
        role="img"
        aria-label={t('practice.handSide.sideLabelSide', {
          sideLabel: sideLabel(side),
        })}
        style={{ flexShrink: 0 }}
      >
        <HandSideMark side={side} />
        <Text size="xs" fw={500} inherit>
          {side === 'left' ? 'L' : 'R'}
        </Text>
      </Group>
    </Tooltip>
  )
}

/**
 * The props in each hand at the start: a hand and its count, left then
 * right as the juggler sees them; the sentence on hover and for a screen
 * reader, which with `rightFirst` adds that the right hand throws first.
 */
export function StartPosition({
  right,
  left,
  rightFirst = false,
}: {
  right: number
  left: number
  rightFirst?: boolean
}) {
  const { t } = useTranslation()
  const label = rightFirst
    ? t('siteswap.sheets.startRightFirst', { right, left })
    : t('siteswap.sheets.start', { right, left })
  return (
    <Tooltip label={label}>
      <Group gap={10} wrap="nowrap" c="dimmed" role="img" aria-label={label}>
        <Group gap={2} wrap="nowrap">
          <HandSideMark side="left" size={16} />
          <Text size="sm" inherit>
            {left}
          </Text>
        </Group>
        <Group gap={2} wrap="nowrap">
          <HandSideMark side="right" size={16} />
          <Text size="sm" inherit>
            {right}
          </Text>
        </Group>
      </Group>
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
  const { t } = useTranslation()
  return (
    <SegmentedControl
      size="xs"
      aria-label={t('practice.handSide.side')}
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
  const { t } = useTranslation()
  const left = value === 'both' || value === 'left'
  const right = value === 'both' || value === 'right'
  const set = (left: boolean, right: boolean) => {
    onChange(left && right ? 'both' : left ? 'left' : right ? 'right' : '')
  }
  return (
    <Group gap="xs" role="group" aria-label={t('practice.handSide.handsRequired')}>
      <Chip size="xs" checked={left} onChange={(checked) => set(checked, right)}>
        <Group gap={4} wrap="nowrap">
          <HandSideMark side="left" />
          {t('practice.handSide.left')}
        </Group>
      </Chip>
      <Chip size="xs" checked={right} onChange={(checked) => set(left, checked)}>
        <Group gap={4} wrap="nowrap">
          {t('practice.handSide.right')}
          <HandSideMark side="right" />
        </Group>
      </Chip>
      <Text size="xs" c="dimmed" aria-live="polite">
        {value === 'both'
          ? t('practice.handSide.handSeparately')
          : value === ''
            ? t('practice.handSide.logs')
            : t('practice.handSide.handLogsOnly', { sideLabel: sideLabel(value) })}
      </Text>
    </Group>
  )
}
