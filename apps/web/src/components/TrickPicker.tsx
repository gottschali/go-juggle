import { Chip, Group, Stack } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import {
  ALL_TRICKS_LIMIT,
  createTrick,
  trickFieldsFromName,
  trickLabel,
  trickQueries,
} from '../api/tricks'
import { tagQueries } from '../api/tags'
import type { SuggestedTrick, TrickConstraints } from '../api/types'
import { constraintsToFilter } from '../lib/trickConstraints'
import { filterTricks, isFiltering } from '../lib/trickFilter'
import { uuidv7 } from '../lib/uuid'
import { CreatableSelect } from './CreatableSelect'
import { TrickSearchModal } from './TrickSearchModal'

/** The user's tricks, most recently practiced first, then the never practiced by name. */
function byRecency(tricks: SuggestedTrick[]): SuggestedTrick[] {
  return [...tricks].sort((a, b) => {
    if (a.lastPracticedAt && b.lastPracticedAt)
      return b.lastPracticedAt.localeCompare(a.lastPracticedAt)
    if (a.lastPracticedAt) return -1
    if (b.lastPracticedAt) return 1
    return trickLabel(a.trick).localeCompare(trickLabel(b.trick))
  })
}

interface TrickPickerProps {
  /** The picked trick's id, '' for none. */
  value: string
  onChange: (trickId: string, label: string) => void
  /** How many recently practiced tricks to offer as one-tap chips. */
  recent?: number
  size?: 'xs' | 'sm'
  placeholder?: string
  /** Tricks to leave out: the ones a plan or template already names. */
  exclude?: ReadonlySet<string>
  /**
   * The session's or routine's training constraints (#147): the tricks
   * that keep to them come first and fill the chips; the rest stay
   * pickable, marked as outside them.
   */
  constraints?: TrickConstraints
  /**
   * Each pick adds something (a plan entry) instead of setting a value, so
   * the advanced search stays open to add several tricks.
   */
  multiple?: boolean
  /** Called as the advanced search opens and closes, for a parent that would unmount the picker meanwhile. */
  onAdvancedChange?: (open: boolean) => void
}

/** How many of the most recently practiced tricks the search offers before anything is typed. */
const RECENT_IN_SEARCH = 32

/**
 * Picks one of the user's tricks: the ones they practiced last as one-tap
 * chips, everything else (their own tricks and any they have logged) in a
 * search ordered by recency, offering the 32 most recent before anything
 * is typed, an advanced search to filter and sort them all, and a new
 * trick created by typing its name.
 */
export function TrickPicker({
  value,
  onChange,
  recent = 6,
  size = 'xs',
  placeholder = 'Which trick?',
  exclude,
  constraints,
  multiple = false,
  onAdvancedChange,
}: TrickPickerProps) {
  const queryClient = useQueryClient()
  // Shares its cache with the practice log's other trick lookups.
  const tricksQuery = useQuery(trickQueries.leastRecent(ALL_TRICKS_LIMIT))
  const available = byRecency(tricksQuery.data ?? []).filter((s) => !exclude?.has(s.trick.id))
  const filter = useMemo(() => constraintsToFilter(constraints), [constraints])
  const constrained = isFiltering(filter)
  const assignmentsQuery = useQuery({
    ...tagQueries.assignments(),
    enabled: filter.tagIds.length > 0,
  })
  const fitting = useMemo(() => {
    if (!constrained) return new Set(available.map((t) => t.trick.id))
    const tagsByTrick = new Map<string, string[]>()
    for (const a of assignmentsQuery.data ?? [])
      tagsByTrick.set(a.trickId, [...(tagsByTrick.get(a.trickId) ?? []), a.tagId])
    return new Set(filterTricks(available, filter, tagsByTrick).map((t) => t.trick.id))
  }, [available, filter, constrained, assignmentsQuery.data])
  const tricks = constrained
    ? [
        ...available.filter((t) => fitting.has(t.trick.id)),
        ...available.filter((t) => !fitting.has(t.trick.id)),
      ]
    : available
  const label = (s: SuggestedTrick) =>
    fitting.has(s.trick.id) ? trickLabel(s.trick) : `${trickLabel(s.trick)} (outside constraints)`
  const chips = tricks.filter((t) => t.lastPracticedAt && fitting.has(t.trick.id)).slice(0, recent)

  // Adding several tricks, the table keeps the rows it opened with: as each add
  // refreshes `tricks` the picked one would leave, and the rows would shift
  // under the pointer.
  // The dialog is open while it holds rows.
  const [frozenRows, setFrozenRows] = useState<SuggestedTrick[] | null>(null)
  const create = useMutation({
    meta: { startsGuest: true },
    mutationFn: async (name: string) => createTrick(uuidv7(), await trickFieldsFromName(name)),
    onSuccess: (trick) => {
      onChange(trick.id, trickLabel(trick))
      queryClient.invalidateQueries({ queryKey: trickQueries.all() })
    },
  })

  return (
    <Stack gap={6}>
      {chips.length > 0 ? (
        <Group gap={6}>
          {chips.map(({ trick }) => (
            <Chip
              key={trick.id}
              size={size}
              checked={trick.id === value}
              onChange={() => onChange(trick.id, trickLabel(trick))}
            >
              {trickLabel(trick)}
            </Chip>
          ))}
        </Group>
      ) : null}
      <CreatableSelect
        size={size}
        placeholder={placeholder}
        aria-label="Trick"
        data={tricks.map((s) => ({ value: s.trick.id, label: label(s) }))}
        value={value || null}
        onSelect={(id) => {
          const picked = tricks.find((t) => t.trick.id === id)
          onChange(id, picked ? trickLabel(picked.trick) : '')
        }}
        onCreate={(name) => create.mutate(name)}
        creating={create.isPending}
        initialLimit={RECENT_IN_SEARCH}
        onAdvancedSearch={() => {
          setFrozenRows(tricks)
          onAdvancedChange?.(true)
        }}
      />
      <TrickSearchModal
        opened={frozenRows !== null}
        onClose={() => {
          setFrozenRows(null)
          onAdvancedChange?.(false)
        }}
        rows={multiple && frozenRows ? frozenRows : tricks}
        multiple={multiple}
        onPick={(trick) => onChange(trick.id, trickLabel(trick))}
      />
    </Stack>
  )
}
