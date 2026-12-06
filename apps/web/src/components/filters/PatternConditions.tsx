import { ActionIcon, Button, Group, NumberInput, Select, Stack, Text } from '@mantine/core'
import { AddIcon, RemoveIcon } from '../../icons'
import {
  COMPARE_OPS,
  PATTERN_FIELDS,
  patternField,
  type CompareOp,
  type PatternCondition,
  type PatternFieldKey,
} from '../../lib/patternFilter'

interface PatternConditionsProps {
  value: PatternCondition[]
  onChange: (value: PatternCondition[]) => void
}

const FIELD_OPTIONS = PATTERN_FIELDS.map((f) => ({ value: f.key, label: f.label }))
const FLAG_OPS = [
  { value: '=', label: 'is' },
  { value: '!=', label: 'is not' },
]

/**
 * Conditions built from any fact of a pattern: pick a field, a comparison
 * and a value. For the niche facts (scramblable, orbits, the computed
 * difficulty) that don't earn a control of their own; every one of
 * PATTERN_FIELDS is on offer, so a new fact shows up here by itself.
 */
export function PatternConditions({ value, onChange }: PatternConditionsProps) {
  const update = (i: number, patch: Partial<PatternCondition>) =>
    onChange(value.map((c, j) => (j === i ? { ...c, ...patch } : c)))
  const setField = (i: number, key: PatternFieldKey) => {
    const field = patternField(key)
    update(i, field.kind === 'flag' ? { field: key, op: '=', value: 1 } : { field: key })
  }
  return (
    <div>
      <Text size="sm" fw={600} mb={4} lh={1.3}>
        Conditions
      </Text>
      <Stack gap="xs">
        {value.map((condition, i) => {
          const field = patternField(condition.field)
          const n = i + 1
          return (
            <div key={i}>
              <Group gap="xs">
                <Select
                  aria-label={`Condition ${n}: field`}
                  data={FIELD_OPTIONS}
                  value={condition.field}
                  onChange={(key) => key && setField(i, key as PatternFieldKey)}
                  allowDeselect={false}
                  searchable
                  flex={{ base: '1 0 100%', xs: '1 1 190px' }}
                />
                {field.kind === 'flag' ? (
                  <Select
                    aria-label={`Condition ${n}: is or is not`}
                    data={FLAG_OPS}
                    value={condition.op === '!=' ? '!=' : '='}
                    onChange={(op) => op && update(i, { op: op as CompareOp, value: 1 })}
                    allowDeselect={false}
                    w={100}
                  />
                ) : (
                  <>
                    <Select
                      aria-label={`Condition ${n}: comparison`}
                      data={COMPARE_OPS}
                      value={condition.op}
                      onChange={(op) => op && update(i, { op: op as CompareOp })}
                      allowDeselect={false}
                      w={70}
                    />
                    <NumberInput
                      aria-label={`Condition ${n}: value`}
                      value={condition.value}
                      onChange={(v) => update(i, { value: typeof v === 'number' ? v : 0 })}
                      allowDecimal={!field.integer}
                      w={90}
                    />
                  </>
                )}
                <ActionIcon
                  ml="auto"
                  aria-label={`Remove condition ${n}`}
                  onClick={() => onChange(value.filter((_, j) => j !== i))}
                >
                  <RemoveIcon size={16} />
                </ActionIcon>
              </Group>
              {field.description ? (
                <Text size="xs" c="dimmed" mt={2}>
                  {field.description}
                </Text>
              ) : null}
            </div>
          )
        })}
        <Group>
          <Button
            variant="subtle"
            size="xs"
            leftSection={<AddIcon size={14} />}
            onClick={() => onChange([...value, { field: 'orbits', op: '=', value: 1 }])}
          >
            Add condition
          </Button>
        </Group>
      </Stack>
    </div>
  )
}
