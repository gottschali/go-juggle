import { Button, Group, Loader, Modal, Stack, Text } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { addCommunityTrick, copyTrick, trickLabel, trickQueries } from '../api/tricks'
import type { Trick, TrickLibraryEntry } from '../api/types'
import { AddIcon } from '../icons'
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
  const label = trickLabel(trick)
  return (
    <Modal opened title={`Add ${label} to your library`} onClose={onClose}>
      <Stack gap="sm">
        {matches.isPending ? <Loader aria-label="Finding community matches" /> : null}
        <ErrorAlert error={matches.error} title="Could not find community matches" />
        <ErrorAlert error={save.error} title="Could not add the trick" />
        {options.length > 0 ? (
          <>
            <Text size="sm">
              {options.length === 1
                ? `${label} is in the community catalog. Add it to your library to log practice and set goals on it.`
                : `${label} is in the community catalog more than once. Pick the one to add to your library.`}
            </Text>
            {options.map((match) => {
              const name = match.name ?? label
              return (
                <Group key={match.id} justify="space-between" wrap="nowrap">
                  <Text size="sm">
                    {name}
                    {match.props ? ` · ${match.props} props` : ''}
                  </Text>
                  <Button
                    size="xs"
                    variant={options.length === 1 ? 'filled' : 'default'}
                    leftSection={<AddIcon size={14} />}
                    aria-label={`Add to library: ${name}`}
                    loading={save.isPending && save.variables === match.id}
                    disabled={save.isPending}
                    onClick={() => save.mutate(match.id)}
                  >
                    Add to library
                  </Button>
                </Group>
              )
            })}
          </>
        ) : matches.isSuccess ? (
          <>
            <Text size="sm">
              {label} is not in the community catalog. Copy it to your library to log practice on
              it; the copy is yours to edit.
            </Text>
            <Group justify="flex-end">
              <Button loading={save.isPending} onClick={() => save.mutate(undefined)}>
                Copy to my library
              </Button>
            </Group>
          </>
        ) : null}
      </Stack>
    </Modal>
  )
}
