import { Button, Group, Modal, MultiSelect, Stack, Text } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { trickLabel, trickQueries } from '../api/tricks'
import type { Trick } from '../api/types'
import { MergeIcon } from '../icons'
import { trickHref } from '../lib/routes'
import { looseOptionsFilter } from '../lib/search'
import { MergeTricksModal } from './MergeTricksModal'

/**
 * Merges a trick with others of the user's, from the trick's own page:
 * first the tricks to merge it with, then the merge dialog itself
 * (`MergeTricksModal`) to pick what to keep. The tricks of the same
 * pattern (1663 and 6631 are one) are preselected, since those are the
 * usual duplicates, but any other trick of the user's can be added.
 */
export function MergeWithTricksModal({ trick, onClose }: { trick: Trick; onClose: () => void }) {
  const navigate = useNavigate()
  const tricksQuery = useQuery(trickQueries.list())
  const patternQuery = useQuery({
    ...trickQueries.pattern(trick.id),
    enabled: Boolean(trick.siteswap),
  })
  const [picked, setPicked] = useState<string[] | null>(null)
  const [reviewing, setReviewing] = useState(false)

  const others = (tricksQuery.data ?? []).filter((t) => t.owned && t.id !== trick.id)
  const sameIds = (patternQuery.data?.tricks ?? []).map((t) => t.id).filter((id) => id !== trick.id)
  // Untouched, the pick is the same-pattern tricks, whenever they arrive.
  const selected = picked ?? sameIds
  const chosen = others.filter((t) => selected.includes(t.id))
  // The default siteswap is the shared pattern only while every trick is of it.
  const allSamePattern = chosen.every((t) => sameIds.includes(t.id))

  if (reviewing) {
    return (
      <MergeTricksModal
        opened
        tricks={[trick, ...chosen]}
        pattern={allSamePattern ? patternQuery.data?.pattern : undefined}
        onClose={onClose}
        // The trick kept may be another: this page's trick is gone then.
        onMerged={(kept) => {
          if (kept.id !== trick.id) void navigate(trickHref(kept.id), { replace: true })
        }}
      />
    )
  }

  return (
    <Modal opened onClose={onClose} title={`Merge ${trickLabel(trick)} with`}>
      <Stack gap="md">
        <MultiSelect
          label="Tricks to merge in"
          placeholder={chosen.length > 0 ? undefined : 'Pick tricks'}
          description={
            sameIds.length > 0
              ? 'The tricks of the same pattern are picked for you. Add any other of yours.'
              : 'Any of your tricks.'
          }
          data={others.map((t) => ({
            value: t.id,
            label: t.name && t.siteswap ? `${trickLabel(t)} (${t.siteswap})` : trickLabel(t),
          }))}
          value={selected}
          onChange={setPicked}
          searchable
          filter={looseOptionsFilter}
          nothingFoundMessage="No other trick of yours"
          clearable
        />
        <Text size="sm" c="dimmed">
          You choose which one stays on the next step. Logs, goals, tags, links and list places of
          the others move to it.
        </Text>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            leftSection={<MergeIcon size={16} />}
            onClick={() => setReviewing(true)}
            disabled={chosen.length === 0}
            // Not the picker, which would open its list over the dialog.
            data-autofocus
          >
            Next
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
