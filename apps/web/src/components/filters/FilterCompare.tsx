import { Group, Input, NumberInput, Select } from '@mantine/core'
import { useState } from 'react'
import { COMPARE_OPS, type CompareOp } from '../../lib/patternFilter'
import { useTranslation } from 'react-i18next'

export interface Comparison {
  op: CompareOp
  value: number
}

interface FilterCompareProps {
  label: string
  description?: string
  /** null while nothing is compared: the number is empty, and nothing filters. */
  value: Comparison | null
  onChange: (value: Comparison | null) => void
  /** The operator a fresh comparison starts with. */
  defaultOp?: CompareOp
  min?: number
  max?: number
}

/**
 * A number compared with a value (≤, =, ≥, ...): a trick table's
 * multiplex size. Clearing the number turns the filter off.
 */
export function FilterCompare({
  label,
  description,
  value,
  onChange,
  defaultOp = '<=',
  min,
  max,
}: FilterCompareProps) {
  const { t } = useTranslation()
  // The operator picked before a number is: kept until one comes.
  const [pendingOp, setPendingOp] = useState(defaultOp)
  const op = value?.op ?? pendingOp
  return (
    <Input.Wrapper label={label} description={description}>
      <Group gap="xs" wrap="nowrap" mt={description ? 4 : 0}>
        <Select
          aria-label={t('ui.labelComparison', '{{label}}: comparison', { label })}
          data={COMPARE_OPS}
          value={op}
          onChange={(next) => {
            if (!next) return
            setPendingOp(next as CompareOp)
            if (value) onChange({ ...value, op: next as CompareOp })
          }}
          allowDeselect={false}
          w={80}
        />
        <NumberInput
          aria-label={t('ui.labelValue', '{{label}}: value', { label })}
          placeholder={t('shared.any', 'Any')}
          min={min}
          max={max}
          value={value?.value ?? ''}
          onChange={(n) => onChange(typeof n === 'number' ? { op, value: n } : null)}
          w={100}
        />
      </Group>
    </Input.Wrapper>
  )
}
