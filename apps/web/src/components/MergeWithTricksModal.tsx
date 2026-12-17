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
import { useTranslation } from 'react-i18next'

/**
 * Merges a trick with others of the user's, from the trick's own page:
 * first the tricks to merge it with, then the merge dialog itself
 * (`MergeTricksModal`) to pick what to keep. The tricks of the same
 * pattern (1663 and 6631 are one) are preselected, since those are the
 * usual duplicates, but any other trick of the user's can be added.
 */
export function MergeWithTricksModal({ trick, onClose }: { trick: Trick; onClose: () => void }) {
  const { t } = useTranslation()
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
    <Modal
      opened
      onClose={onClose}
      title={t('tricks.mergeWithTricks.mergeTrickLabel', {
        trickLabel: trickLabel(trick),
      })}
    >
      <Stack gap="md">
        <MultiSelect
          label={t('tricks.mergeWithTricks.merge')}
          placeholder={chosen.length > 0 ? undefined : t('tricks.mergeWithTricks.pickTricks')}
          description={
            sameIds.length > 0
              ? t('tricks.mergeWithTricks.patternPicked')
              : t('tricks.mergeWithTricks.tricks')
          }
          data={others.map((t) => ({
            value: t.id,
            label: t.name && t.siteswap ? `${trickLabel(t)} (${t.siteswap})` : trickLabel(t),
          }))}
          value={selected}
          onChange={setPicked}
          searchable
          filter={looseOptionsFilter}
          nothingFoundMessage={t('tricks.mergeWithTricks.noOtherTrick')}
          clearable
        />
        <Text size="sm" c="dimmed">
          {t('tricks.mergeWithTricks.chooseWhichStays')}
        </Text>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            leftSection={<MergeIcon size={16} />}
            onClick={() => setReviewing(true)}
            disabled={chosen.length === 0}
            // Not the picker, which would open its list over the dialog.
            data-autofocus
          >
            {t('tricks.next')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
