import { Group, Radio, SegmentedControl, Stack, Text } from '@mantine/core'
import { useId, type ReactNode } from 'react'
import type { FilterMode } from '../../lib/patternFilter'
import i18next from 'i18next'

interface FilterModeRadioProps {
  /** A string, or a label with a glossary Term in it. */
  label: ReactNode
  /** What the fact means, for the less obvious ones (prime, excited). */
  description?: string
  value: FilterMode
  onChange: (mode: FilterMode) => void
  /**
   * One line: the label beside a small segmented control, for a dialog
   * that stacks several of these. Radios below the label otherwise.
   */
  inline?: boolean
}

const MODES: { value: FilterMode; label: string }[] = [
  {
    value: 'include',
    get label() {
      return i18next.t('shared.include', 'Include')
    },
  },
  {
    value: 'only',
    get label() {
      return i18next.t('glossary.only', 'Only')
    },
  },
  {
    value: 'exclude',
    get label() {
      return i18next.t('glossary.exclude', 'Exclude')
    },
  },
]

/**
 * Include / only / exclude for one yes/no fact of a pattern: the
 * generator's prime and excited filters, a trick table's kinds. Include
 * doesn't filter.
 */
export function FilterModeRadio({
  label,
  description,
  value,
  onChange,
  inline = false,
}: FilterModeRadioProps) {
  const labelId = useId()
  if (inline) {
    return (
      <Group justify="space-between" gap="xs" wrap="nowrap">
        <Stack gap={0}>
          <Text id={labelId} size="sm" fw={600} lh={1.3}>
            {label}
          </Text>
          {description ? (
            <Text size="xs" c="dimmed" lh={1.3}>
              {description}
            </Text>
          ) : null}
        </Stack>
        <SegmentedControl
          size="xs"
          aria-labelledby={labelId}
          data={MODES}
          value={value}
          onChange={(v) => onChange(v as FilterMode)}
          style={{ flexShrink: 0 }}
        />
      </Group>
    )
  }
  return (
    <Radio.Group
      label={label}
      description={description}
      value={value}
      onChange={(v) => onChange(v as FilterMode)}
    >
      <Group gap="sm" mt="xs">
        {MODES.map((m) => (
          <Radio key={m.value} value={m.value} label={m.label} />
        ))}
      </Group>
    </Radio.Group>
  )
}
