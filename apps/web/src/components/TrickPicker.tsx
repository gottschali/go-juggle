import { Chip, Group, Stack } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { fetchLeastRecentlyPracticed } from '../api/practice'
import { createTrick, trickFieldsFromName, trickLabel } from '../api/tricks'
import type { SuggestedTrick } from '../api/types'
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
}: TrickPickerProps) {
  const queryClient = useQueryClient()
  // Shares its cache with the practice log's other trick lookups.
  const tricksQuery = useQuery({
    queryKey: ['tricks-least-recent', 500],
    queryFn: () => fetchLeastRecentlyPracticed(500),
  })
  const tricks = byRecency(tricksQuery.data ?? []).filter((s) => !exclude?.has(s.trick.id))
  const chips = tricks.filter((t) => t.lastPracticedAt).slice(0, recent)

  const [searching, setSearching] = useState(false)
  const create = useMutation({
    mutationFn: async (name: string) => createTrick(uuidv7(), await trickFieldsFromName(name)),
    onSuccess: (trick) => {
      onChange(trick.id, trickLabel(trick))
      queryClient.invalidateQueries({ queryKey: ['tricks-least-recent'] })
      queryClient.invalidateQueries({ queryKey: ['tricks'] })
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
        data={tricks.map((s) => ({ value: s.trick.id, label: trickLabel(s.trick) }))}
        value={value || null}
        onSelect={(id) => {
          const picked = tricks.find((t) => t.trick.id === id)
          onChange(id, picked ? trickLabel(picked.trick) : '')
        }}
        onCreate={(name) => create.mutate(name)}
        creating={create.isPending}
        initialLimit={RECENT_IN_SEARCH}
        onAdvancedSearch={() => setSearching(true)}
      />
      <TrickSearchModal
        opened={searching}
        onClose={() => setSearching(false)}
        rows={tricks}
        onPick={(trick) => onChange(trick.id, trickLabel(trick))}
      />
    </Stack>
  )
}
