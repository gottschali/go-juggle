import { Button, Group, Loader, Modal, Stack, Text } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { addCommunityTrick, copyTrick, trickLabel, trickQueries } from '../api/tricks'
import type { Trick } from '../api/types'
import { invalidateTrickLibrary } from '../lib/invalidate'
import { trickHref } from '../lib/routes'
import { uuidv7 } from '../lib/uuid'
import { ErrorAlert } from './ErrorAlert'

/** Offers community matches before making a private copy of a shared trick. */
export function SaveSharedTrickModal({
  trick,
  listId,
  onClose,
}: {
  trick: Trick
  listId?: string
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const matches = useQuery(trickQueries.sharedCommunityMatches(trick.id, listId))
  const save = useMutation({
    mutationFn: async (communityId?: string) => {
      if (communityId) {
        await addCommunityTrick(communityId)
        return { id: communityId, copy: false }
      }
      const copied = await copyTrick(trick.id, uuidv7(), listId)
      return { id: copied.id, copy: true }
    },
    onSuccess: async ({ id, copy }) => {
      invalidateTrickLibrary(queryClient)
      onClose()
      await navigate(trickHref(id), { state: copy ? { editing: true } : undefined })
    },
  })

  return (
    <Modal opened title="Add to my library" onClose={onClose}>
      <Stack gap="sm">
        {matches.isPending ? <Loader aria-label="Finding community matches" /> : null}
        <ErrorAlert error={matches.error} title="Could not find community matches" />
        {(matches.data ?? []).length > 0 ? (
          <Stack gap="xs">
            <Text fw={500}>Use a community version</Text>
            {matches.data?.map((match) => {
              const name = match.name ?? trickLabel(trick)
              return (
                <Group key={match.id} justify="space-between">
                  <Text size="sm">
                    {name}
                    {match.props ? ` · ${match.props} props` : ''}
                  </Text>
                  <Button
                    size="xs"
                    variant="default"
                    aria-label={`Add ${name}`}
                    loading={save.isPending && save.variables === match.id}
                    disabled={save.isPending}
                    onClick={() => save.mutate(match.id)}
                  >
                    Add
                  </Button>
                </Group>
              )
            })}
          </Stack>
        ) : null}
        <ErrorAlert error={save.error} title="Could not add the trick" />
        <Group justify="flex-end">
          <Button
            variant={matches.data?.length ? 'default' : 'filled'}
            loading={save.isPending && save.variables === undefined}
            disabled={matches.isPending || save.isPending}
            onClick={() => save.mutate(undefined)}
          >
            Make my own copy
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
