import { Badge, Button, Group, MultiSelect, Stack, Text } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { tagQueries } from '../api/tags'
import { ALL_TRICKS_LIMIT, trickQueries } from '../api/tricks'
import type { TrickConstraints } from '../api/types'
import { dangerColor } from '../colors'
import { FilterIcon } from '../icons'
import { looseOptionsFilter } from '../lib/search'
import { constraintsToFilter, describeFilter, filterToConstraints } from '../lib/trickConstraints'
import {
  emptyTrickFilter,
  MAX_DIFFICULTY,
  maxTrickHeight,
  MIN_DIFFICULTY,
  type TrickFilter,
} from '../lib/trickFilter'
import { FilterDialog } from './filters/FilterDialog'
import { FilterRange } from './filters/FilterRange'
import { HelpLink } from './HelpLink'
import { PatternFilterFields } from './filters/PatternFilterFields'

/** The prop counts a constraint offers: a solo juggler's range. */
const PROP_OPTIONS = Array.from({ length: 12 }, (_, i) => String(i + 1))

interface TrainingConstraintsProps {
  /** The stored constraints; undefined for none. */
  value: TrickConstraints | undefined
  /** Stores new constraints, undefined to clear them. */
  onSave: (value: TrickConstraints | undefined) => Promise<unknown>
  /** Shows the constraints without a way to change them: a session that has ended. */
  readOnly?: boolean
  /** Says what the constraints shape, under the heading. */
  description?: string
}

/**
 * A practice session's or routine's training constraints (#147): the
 * filters its suggestions keep to, such as at most five balls or a throw
 * of 4. Shown as a line of short phrases, edited in a dialog with the trick
 * library's own filters. Review slots, the practice suggestions and the
 * trick pickers keep to them; any trick can still be logged.
 */
export function TrainingConstraints({
  value,
  onSave,
  readOnly = false,
  description = 'Suggestions, review slots and trick pickers keep to these. Any trick can still be logged.',
}: TrainingConstraintsProps) {
  const tagsQuery = useQuery(tagQueries.list())
  const tagName = (id: string) => tagsQuery.data?.find((t) => t.id === id)?.name
  const stored = useMemo(() => constraintsToFilter(value), [value])
  const phrases = describeFilter(stored, tagName)
  const [opened, setOpened] = useState(false)
  if (readOnly && phrases.length === 0) return null
  return (
    <Stack gap={4}>
      <Group gap="xs" wrap="wrap">
        <Group gap={4} wrap="nowrap">
          <FilterIcon size={14} />
          <Text size="sm" fw={500}>
            Constraints
          </Text>
          <HelpLink
            topic="constraints"
            label="Why a session might keep to constraints, and what they change"
          />
        </Group>
        {phrases.length > 0 ? (
          phrases.map((p) => (
            <Badge key={p} size="sm" tt="none">
              {p}
            </Badge>
          ))
        ) : (
          <Text size="sm" c="dimmed">
            None
          </Text>
        )}
        {readOnly ? null : (
          <Button size="compact-xs" variant="subtle" onClick={() => setOpened(true)}>
            {phrases.length > 0 ? 'Edit' : 'Set constraints'}
          </Button>
        )}
      </Group>
      {readOnly ? null : (
        <Text size="xs" c="dimmed">
          {description}
        </Text>
      )}
      {opened ? (
        <TrainingConstraintsDialog
          initial={stored}
          onClose={() => setOpened(false)}
          onSave={async (filter) => {
            await onSave(filterToConstraints(filter))
            setOpened(false)
          }}
        />
      ) : null}
    </Stack>
  )
}

/** The dialog editing constraints; saved on Done, so nothing changes until then. */
function TrainingConstraintsDialog({
  initial,
  onClose,
  onSave,
}: {
  initial: TrickFilter
  onClose: () => void
  onSave: (filter: TrickFilter) => Promise<void>
}) {
  const [draft, setDraft] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const tagsQuery = useQuery(tagQueries.list())
  // The same read as the trick pickers, so the height chips reach the
  // highest throw among the user's tricks.
  const tricksQuery = useQuery(trickQueries.leastRecent(ALL_TRICKS_LIMIT))
  const maxHeight = useMemo(() => maxTrickHeight(tricksQuery.data ?? []), [tricksQuery.data])
  const set = (patch: Partial<TrickFilter>) => setDraft((d) => ({ ...d, ...patch }))
  const save = async () => {
    setSaving(true)
    try {
      await onSave(draft)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the constraints')
    } finally {
      setSaving(false)
    }
  }
  return (
    <FilterDialog
      opened
      onClose={onClose}
      onDone={save}
      doneLoading={saving}
      title="Training constraints"
      onReset={() => setDraft(emptyTrickFilter)}
      canReset={filterToConstraints(draft) !== undefined}
    >
      <Group gap="md" align="flex-end" wrap="wrap">
        <MultiSelect
          label="Props"
          placeholder={draft.props.length ? undefined : 'Any'}
          data={PROP_OPTIONS}
          value={draft.props.map(String)}
          onChange={(values) => set({ props: values.map(Number).sort((a, b) => a - b) })}
          w={180}
          clearable
        />
        <MultiSelect
          label="Tags"
          placeholder={draft.tagIds.length ? undefined : 'Any'}
          data={(tagsQuery.data ?? []).map((t) => ({ value: t.id, label: t.name }))}
          value={draft.tagIds}
          onChange={(tagIds) => set({ tagIds })}
          w={200}
          searchable
          filter={looseOptionsFilter}
          clearable
        />
        <div style={{ width: 200, paddingBottom: 6 }}>
          <FilterRange
            label="Difficulty"
            min={MIN_DIFFICULTY}
            max={MAX_DIFFICULTY}
            value={draft.difficulty}
            onChange={(difficulty) => set({ difficulty })}
          />
        </div>
      </Group>
      <PatternFilterFields
        value={draft.pattern}
        onChange={(pattern) => set({ pattern })}
        maxHeight={maxHeight}
      />
      {error ? (
        <Text size="sm" c={dangerColor}>
          {error}
        </Text>
      ) : null}
    </FilterDialog>
  )
}
