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
import { useTranslation } from 'react-i18next'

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
  const { t } = useTranslation()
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
    <Modal
      opened
      title={t('trick.addLabelToYourLibrary', 'Add {{label}} to your library', { label })}
      onClose={onClose}
    >
      <Stack gap="sm">
        {matches.isPending ? (
          <Loader aria-label={t('trick.findingCommunityMatches', 'Finding community matches')} />
        ) : null}
        <ErrorAlert
          error={matches.error}
          title={t('trick.couldNotFindCommunityMatches', 'Could not find community matches')}
        />
        <ErrorAlert
          error={save.error}
          title={t('shared.couldNotAddTheTrick', 'Could not add the trick')}
        />
        {options.length > 0 ? (
          <>
            <Text size="sm">
              {options.length === 1
                ? t(
                    'trick.labelIsInTheCommunityCatalogAddItToYour',
                    '{{label}} is in the community catalog. Add it to your library to log practice and set goals on it.',
                    { label },
                  )
                : t(
                    'trick.labelIsInTheCommunityCatalogMoreThanOnce',
                    '{{label}} is in the community catalog more than once. Pick the one to add to your library.',
                    { label },
                  )}
            </Text>
            {options.map((match) => {
              const name = match.name ?? label
              return (
                <Group key={match.id} justify="space-between" wrap="nowrap">
                  <Text size="sm">
                    {name}
                    {match.props
                      ? t('shared.countProps', {
                          defaultValue_one: '{{count}} prop',
                          defaultValue_other: '{{count}} props',
                          count: match.props,
                        })
                      : ''}
                  </Text>
                  <Button
                    size="xs"
                    variant={options.length === 1 ? 'filled' : 'default'}
                    leftSection={<AddIcon size={14} />}
                    aria-label={t('trick.addToLibraryName', 'Add to library: {{name}}', { name })}
                    loading={save.isPending && save.variables === match.id}
                    disabled={save.isPending}
                    onClick={() => save.mutate(match.id)}
                  >
                    {t('trick.addToLibrary', 'Add to library')}
                  </Button>
                </Group>
              )
            })}
          </>
        ) : matches.isSuccess ? (
          <>
            <Text size="sm">
              {t(
                'trick.labelIsNotInTheCommunityCatalogCopyItTo',
                '{{label}} is not in the community catalog. Copy it to your library to log practice on it; the copy is yours to edit.',
                { label },
              )}
            </Text>
            <Group justify="flex-end">
              <Button loading={save.isPending} onClick={() => save.mutate(undefined)}>
                {t('trick.copyToMyLibrary', 'Copy to my library')}
              </Button>
            </Group>
          </>
        ) : null}
      </Stack>
    </Modal>
  )
}
