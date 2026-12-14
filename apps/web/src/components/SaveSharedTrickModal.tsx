import { Button, Group, Loader, Modal, Stack, Text } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { addCommunityTrick, copyTrick, trickLabel, trickQueries } from '../api/tricks'
import type { Trick, TrickLibraryEntry } from '../api/types'
import { invalidateTrickLibrary } from '../lib/invalidate'
import { trickHref } from '../lib/routes'
import { uuidv7 } from '../lib/uuid'
import { ErrorAlert } from './ErrorAlert'

/** Saves a community match, with a copy as the fallback when there is no match. */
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
    meta: { tourEvent: 'trick-saved', showsError: true, startsGuest: true },
    mutationFn: async (communityId?: string) => {
      if (communityId) {
        await addCommunityTrick(communityId)
        return { id: communityId, copy: false }
      }
      const copied = await copyTrick(trick.id, uuidv7(), listId)
      return { id: copied.id, copy: true }
    },
    onSuccess: async ({ id, copy }) => {
      const entry: TrickLibraryEntry = { archived: false }
      queryClient.setQueryData(trickQueries.libraryEntry(id).queryKey, entry)
      invalidateTrickLibrary(queryClient)
      onClose()
      await navigate(trickHref(id), { state: copy ? { editing: true } : undefined })
    },
  })

  const options = matches.data ?? []
  const onlyMatch = options.length === 1 ? options[0] : undefined
  return (
    <Modal opened title={`Save ${trickLabel(trick)}`} onClose={onClose}>
      <Stack gap="sm">
        {matches.isPending ? <Loader aria-label="Finding community matches" /> : null}
        <ErrorAlert error={matches.error} title="Could not find community matches" />
        <ErrorAlert error={save.error} title="Could not save the trick" />
        {onlyMatch ? (
          <Group justify="flex-end">
            <Button
              h="auto"
              mih={36}
              py={6}
              styles={{ label: { whiteSpace: 'normal' } }}
              loading={save.isPending}
              onClick={() => save.mutate(onlyMatch.id)}
            >
              Save {onlyMatch.name ?? trickLabel(trick)} from the community
            </Button>
          </Group>
        ) : options.length > 1 ? (
          <>
            <Text size="sm">Choose a community version to save.</Text>
            {options.map((match) => {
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
                    aria-label={`Save ${name}`}
                    loading={save.isPending && save.variables === match.id}
                    disabled={save.isPending}
                    onClick={() => save.mutate(match.id)}
                  >
                    Save
                  </Button>
                </Group>
              )
            })}
          </>
        ) : matches.isSuccess ? (
          <>
            <Text size="sm">There’s no community match. You can save a private copy.</Text>
            <Group justify="flex-end">
              <Button loading={save.isPending} onClick={() => save.mutate(undefined)}>
                Make a private copy
              </Button>
            </Group>
          </>
        ) : null}
      </Stack>
    </Modal>
  )
}
