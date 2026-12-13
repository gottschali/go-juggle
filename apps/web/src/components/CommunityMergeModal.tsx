import { Button, Group, Modal, Stack, Text } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { moderateCommunityMerge, trickLabel, type CommunityCatalogFilters } from '../api/tricks'
import type { Trick } from '../api/types'
import { dangerColor } from '../colors'
import { trickHref } from '../lib/routes'
import { CommunityCatalogPanel } from './CommunityCatalogPanel'
import { ErrorAlert } from './ErrorAlert'

/** Lets a moderator choose the community entry that survives a merge. */
export function CommunityMergeModal({ trick, onClose }: { trick: Trick; onClose: () => void }) {
  const [target, setTarget] = useState<Trick | null>(null)
  const [filters, setFilters] = useState<CommunityCatalogFilters>({
    q: '',
    page: 1,
    props: trick.props ?? 0,
    difficulty: 0,
  })
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const merge = useMutation({
    mutationFn: (targetId: string) => moderateCommunityMerge(trick.id, targetId),
    onSuccess: async (kept) => {
      void queryClient.invalidateQueries()
      onClose()
      await navigate(trickHref(kept.id), { replace: true })
    },
  })

  return (
    <Modal
      opened
      onClose={onClose}
      title={`Merge ${trickLabel(trick)}`}
      size={target ? 'md' : 'xl'}
    >
      {target ? (
        <Stack gap="sm">
          <Text size="sm">
            Keep <strong>{trickLabel(target)}</strong>. Each user's practice and library entries
            move to it, and old links to {trickLabel(trick)} open the surviving trick.
          </Text>
          <ErrorAlert error={merge.error} title="Could not merge the tricks" />
          <Group justify="space-between">
            <Button
              variant="default"
              onClick={() => {
                merge.reset()
                setTarget(null)
              }}
            >
              Back
            </Button>
            <Button
              color={dangerColor}
              loading={merge.isPending}
              onClick={() => merge.mutate(target.id)}
            >
              Merge tricks
            </Button>
          </Group>
        </Stack>
      ) : (
        <CommunityCatalogPanel
          filters={filters}
          onChange={(change) =>
            setFilters((current) => ({ ...current, ...change, page: change.page ?? 1 }))
          }
          selection={{ onPick: setTarget, excludeId: trick.id, includeArchived: true }}
        />
      )}
    </Modal>
  )
}
