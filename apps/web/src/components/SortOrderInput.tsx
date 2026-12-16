import { lowercaseFirst } from '../lib/translationText'
import { ActionIcon, Button, Group, Select, Stack, Text, Tooltip } from '@mantine/core'
import {
  AddIcon,
  DeleteIcon,
  MoveDownIcon,
  MoveUpIcon,
  SortAscendingIcon,
  SortDescendingIcon,
} from '../icons'
import { SORT_KEYS, SORT_KEY_LABELS } from '../lib/sortOrder'
import type { SortCriterion, SortKey } from '../lib/sortOrder'
import { ExperimentalRibbon } from './ExperimentalRibbon'
import { dangerColor, neutralColor } from '../colors'
import { useTranslation } from 'react-i18next'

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
  const { t } = useTranslation()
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
      <Text size="sm" fw={600} mb={4} lh={1.3}>
        {t('ui.sortOrder', 'Sort order')}
      </Text>

      <Stack gap="xs">
        {value.map((criterion, index) => {
          // Offer keys not used by other rows, plus this row's own key.
          const options = SORT_KEYS.filter((k) => k === criterion.key || !usedKeys.has(k)).map(
            (k) => ({ value: k, label: SORT_KEY_LABELS[k] }),
          )
          const isAsc = criterion.direction === 'asc'

          const selectField = (
            <Select
              aria-label={t('ui.sortCriterionIndex', 'Sort criterion {{index}}', {
                index: index + 1,
              })}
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
                  color={neutralColor}
                  aria-label={t('ui.moveUp', 'Move up')}
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                >
                  <MoveUpIcon size={16} />
                </ActionIcon>
                <ActionIcon
                  color={neutralColor}
                  aria-label={t('ui.moveDown', 'Move down')}
                  disabled={index === value.length - 1}
                  onClick={() => move(index, 1)}
                >
                  <MoveDownIcon size={16} />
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
                  <ExperimentalRibbon label={t('ui.heuristic', 'Heuristic')}>
                    {selectField}
                  </ExperimentalRibbon>
                ) : (
                  selectField
                )}
              </div>

              <Tooltip
                label={isAsc ? t('ui.ascending', 'Ascending') : t('ui.descending', 'Descending')}
              >
                <ActionIcon
                  variant="default"
                  aria-label={t(
                    'ui.toggleDirectionCurrentlyVal',
                    'Toggle direction (currently {{val}})',
                    {
                      val: isAsc
                        ? lowercaseFirst(t('ui.ascending', 'ascending'))
                        : lowercaseFirst(t('ui.descending', 'descending')),
                    },
                  )}
                  onClick={() =>
                    updateAt(index, { ...criterion, direction: isAsc ? 'desc' : 'asc' })
                  }
                >
                  {isAsc ? <SortAscendingIcon size={18} /> : <SortDescendingIcon size={18} />}
                </ActionIcon>
              </Tooltip>

              <Tooltip label={t('common:remove', 'Remove')}>
                <ActionIcon
                  color={dangerColor}
                  aria-label={t('ui.removeCriterion', 'Remove criterion')}
                  onClick={() => removeAt(index)}
                >
                  <DeleteIcon size={18} />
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
          leftSection={<AddIcon size={16} />}
          onClick={addCriterion}
          disabled={!firstUnusedKey}
        >
          {t('ui.addCriterion', 'Add criterion')}
        </Button>
        <Text size="xs" c="dimmed" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          {t('ui.thenByNotation', 'Then by notation')}
          <SortAscendingIcon size={13} />
        </Text>
      </Group>
    </div>
  )
}
