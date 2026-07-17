import { ActionIcon, Button, Group, Select, Stack, Text, Tooltip } from '@mantine/core'
import { CaretUpIcon } from '@phosphor-icons/react/dist/icons/CaretUp'
import { CaretDownIcon } from '@phosphor-icons/react/dist/icons/CaretDown'
import { PlusIcon } from '@phosphor-icons/react/dist/icons/Plus'
import { SortAscendingIcon } from '@phosphor-icons/react/dist/icons/SortAscending'
import { SortDescendingIcon } from '@phosphor-icons/react/dist/icons/SortDescending'
import { TrashIcon } from '@phosphor-icons/react/dist/icons/Trash'
import { SORT_KEYS, SORT_KEY_LABELS } from '../lib/sortOrder'
import type { SortCriterion, SortKey } from '../lib/sortOrder'
import { ExperimentalRibbon } from './ExperimentalRibbon'

interface SortOrderInputProps {
  value: SortCriterion[]
  onChange: (next: SortCriterion[]) => void
}

/**
 * Ordered, combinable sort-order builder. Order is priority: each criterion
 * breaks the ties left by the one above it. The backend always appends
 * `notation` as a final tiebreaker, shown here as a fixed footer.
 */
export function SortOrderInput({ value, onChange }: SortOrderInputProps) {
  const usedKeys = new Set(value.map((c) => c.key))
  const firstUnusedKey = SORT_KEYS.find((k) => !usedKeys.has(k))

  const updateAt = (index: number, next: SortCriterion) =>
    onChange(value.map((c, i) => (i === index ? next : c)))

  const removeAt = (index: number) => onChange(value.filter((_, i) => i !== index))

  const move = (index: number, delta: number) => {
    const target = index + delta
    if (target < 0 || target >= value.length) return
    const next = value.slice()
    ;[next[index], next[target]] = [next[target], next[index]]
    onChange(next)
  }

  const addCriterion = () => {
    if (!firstUnusedKey) return
    onChange([...value, { key: firstUnusedKey, direction: 'asc' }])
  }

  return (
    <div>
      <Text size="sm" fw={600} mb={4} style={{ lineHeight: 1.3 }}>
        Sort order
      </Text>

      <Stack gap="xs">
        {value.map((criterion, index) => {
          // Offer keys not used by other rows, plus this row's own key.
          const options = SORT_KEYS.filter(
            (k) => k === criterion.key || !usedKeys.has(k),
          ).map((k) => ({ value: k, label: SORT_KEY_LABELS[k] }))
          const isAsc = criterion.direction === 'asc'

          const selectField = (
            <Select
              aria-label={`Sort criterion ${index + 1}`}
              data={options}
              value={criterion.key}
              onChange={(v) => v && updateAt(index, { ...criterion, key: v as SortKey })}
              allowDeselect={false}
              renderOption={({ option }) => (
                <Text
                  size="sm"
                  c={option.value === 'difficulty' ? 'dimmed' : undefined}
                  fs={option.value === 'difficulty' ? 'italic' : undefined}
                >
                  {option.label}
                </Text>
              )}
            />
          )

          return (
            <Group key={criterion.key} gap="xs" wrap="nowrap">
              <Group gap={2} wrap="nowrap">
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  aria-label="Move up"
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                >
                  <CaretUpIcon size={16} />
                </ActionIcon>
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  aria-label="Move down"
                  disabled={index === value.length - 1}
                  onClick={() => move(index, 1)}
                >
                  <CaretDownIcon size={16} />
                </ActionIcon>
              </Group>

              <Text
                size="sm"
                c="dimmed"
                w={18}
                ta="right"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {index + 1}.
              </Text>

              <div style={{ flex: 1 }}>
                {criterion.key === 'difficulty' ? (
                  <ExperimentalRibbon label="Heuristic">{selectField}</ExperimentalRibbon>
                ) : (
                  selectField
                )}
              </div>

              <Tooltip label={isAsc ? 'Ascending' : 'Descending'}>
                <ActionIcon
                  variant="default"
                  aria-label={`Toggle direction (currently ${isAsc ? 'ascending' : 'descending'})`}
                  onClick={() =>
                    updateAt(index, { ...criterion, direction: isAsc ? 'desc' : 'asc' })
                  }
                >
                  {isAsc ? <SortAscendingIcon size={18} /> : <SortDescendingIcon size={18} />}
                </ActionIcon>
              </Tooltip>

              <Tooltip label="Remove">
                <ActionIcon
                  variant="subtle"
                  color="red"
                  aria-label="Remove criterion"
                  onClick={() => removeAt(index)}
                >
                  <TrashIcon size={18} />
                </ActionIcon>
              </Tooltip>
            </Group>
          )
        })}
      </Stack>

      <Group justify="space-between" align="center" mt="xs" wrap="nowrap">
        <Button
          variant="subtle"
          size="compact-sm"
          leftSection={<PlusIcon size={16} />}
          onClick={addCriterion}
          disabled={!firstUnusedKey}
        >
          Add criterion
        </Button>
        <Text size="xs" c="dimmed" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          then by notation
          <SortAscendingIcon size={13} />
          (always applied)
        </Text>
      </Group>
    </div>
  )
}
