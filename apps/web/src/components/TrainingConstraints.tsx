import { Badge, Button, Group, MultiSelect, Text, Tooltip } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { tagQueries } from '../api/tags'
import { ALL_TRICKS_LIMIT, trickQueries } from '../api/tricks'
import type { TrickConstraints } from '../api/types'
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
import { ErrorText } from './ErrorAlert'
import { useTranslation } from 'react-i18next'

/** The prop counts a constraint offers: a solo juggler's range. */
const PROP_OPTIONS = Array.from({ length: 12 }, (_, i) => String(i + 1))

const DEFAULT_DESCRIPTION =
  'Suggestions, review slots and trick pickers keep to these. Any trick can still be logged.'

interface TrainingConstraintsProps {
  /** The stored constraints; undefined for none. */
  value: TrickConstraints | undefined
  /** Stores new constraints, undefined to clear them. */
  onSave: (value: TrickConstraints | undefined) => Promise<unknown>
  /** Says what the constraints shape, in the tooltip. */
  description?: string
}

/**
 * A practice session's or routine's training constraints (#147): the
 * filters its suggestions keep to, such as at most five balls or a throw
 * of 4. A button among the plan's actions, with how many are set, and the
 * trick library's own filters in a dialog. Review slots, the practice
 * suggestions and the trick pickers keep to them; any trick can still be
 * logged. It is an advanced setting, so it sits with the actions rather
 * than above the plan.
 */
export function TrainingConstraints({
  value,
  onSave,
  description = DEFAULT_DESCRIPTION,
}: TrainingConstraintsProps) {
  const { t } = useTranslation()
  const tagsQuery = useQuery(tagQueries.list())
  const tagName = (id: string) => tagsQuery.data?.find((t) => t.id === id)?.name
  const stored = useMemo(() => constraintsToFilter(value), [value])
  const count = describeFilter(stored, tagName).length
  const [opened, setOpened] = useState(false)
  return (
    <>
      <Tooltip label={description} multiline w={260}>
        <Button
          size="compact-sm"
          variant={count > 0 ? 'light' : 'subtle'}
          leftSection={<FilterIcon size={14} />}
          // The word is left out on a phone, so the row of plan actions fits one line.
          aria-label={
            count > 0
              ? t('shared.constraintsCount', 'Constraints ({{count}})', { count })
              : t('ui.constraints', 'Constraints')
          }
          onClick={() => setOpened(true)}
        >
          <Text component="span" inherit visibleFrom="sm">
            {t('ui.constraints', 'Constraints')}
          </Text>
          {count > 0 ? (
            <Text component="span" inherit ml={{ sm: 4 }}>
              ({count})
            </Text>
          ) : null}
        </Button>
      </Tooltip>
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
    </>
  )
}

/** The constraints of a session that has ended, as short phrases: nothing to change, so no button. */
export function TrainingConstraintsSummary({ value }: { value: TrickConstraints | undefined }) {
  const { t } = useTranslation()
  const tagsQuery = useQuery(tagQueries.list())
  const phrases = describeFilter(
    constraintsToFilter(value),
    (id) => tagsQuery.data?.find((t) => t.id === id)?.name,
  )
  if (phrases.length === 0) return null
  return (
    <Group gap="xs" wrap="wrap">
      <Text size="sm" c="dimmed">
        {t('ui.constraints', 'Constraints')}
      </Text>
      {phrases.map((p) => (
        <Badge key={p} size="sm" tt="none">
          {p}
        </Badge>
      ))}
    </Group>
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
  const { t } = useTranslation()
  const [draft, setDraft] = useState(initial)
  const [error, setError] = useState<unknown>(null)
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
      setError(err)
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
      title={t('ui.trainingConstraints', 'Training constraints')}
      onReset={() => setDraft(emptyTrickFilter)}
      canReset={filterToConstraints(draft) !== undefined}
    >
      <Group gap={4} wrap="nowrap" align="flex-start">
        <Text size="sm" c="dimmed">
          {t(
            'ui.suggestionsReviewSlotsAndTrickPickers',
            'Suggestions, review slots and trick pickers keep to these.',
          )}
        </Text>
        <HelpLink
          topic="constraints"
          label={t(
            'ui.whyASessionMightKeepToConstraintsAndWhat',
            'Why a session might keep to constraints, and what they change',
          )}
        />
      </Group>
      <Group gap="md" align="flex-end" wrap="wrap">
        <MultiSelect
          label={t('shared.props', 'Props')}
          placeholder={draft.props.length ? undefined : t('shared.any', 'Any')}
          data={PROP_OPTIONS}
          value={draft.props.map(String)}
          onChange={(values) => set({ props: values.map(Number).sort((a, b) => a - b) })}
          w={180}
          clearable
        />
        <MultiSelect
          label={t('shared.tags', 'Tags')}
          placeholder={draft.tagIds.length ? undefined : t('shared.any', 'Any')}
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
            label={t('shared.difficulty', 'Difficulty')}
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
      <ErrorText error={error} size="sm" />
    </FilterDialog>
  )
}
