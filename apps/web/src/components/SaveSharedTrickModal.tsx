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
import { failedText } from '../lib/translationText'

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
    <Modal opened title={t('tricks.saveSharedTrick.addLabelLibrary', { label })} onClose={onClose}>
      <Stack gap="sm">
        {matches.isPending ? (
          <Loader aria-label={t('tricks.saveSharedTrick.findingCommunityMatches')} />
        ) : null}
        <ErrorAlert error={matches.error} title={t('tricks.saveSharedTrick.findCommunityFailed')} />
        <ErrorAlert error={save.error} title={failedText('add', t('tricks.theTrick'))} />
        {options.length > 0 ? (
          <>
            <Text size="sm">
              {options.length === 1
                ? t('tricks.saveSharedTrick.labelCommunityCatalogAdd', { label })
                : t('tricks.saveSharedTrick.labelCommunityCatalog', { label })}
            </Text>
            {options.map((match) => {
              const name = match.name ?? label
              return (
                <Group key={match.id} justify="space-between" wrap="nowrap">
                  <Text size="sm">
                    {name}
                    {match.props ? t('common.countProps', { count: match.props }) : ''}
                  </Text>
                  <Button
                    size="xs"
                    variant={options.length === 1 ? 'filled' : 'default'}
                    leftSection={<AddIcon size={14} />}
                    aria-label={t('tricks.saveSharedTrick.addLibraryName', { name })}
                    loading={save.isPending && save.variables === match.id}
                    disabled={save.isPending}
                    onClick={() => save.mutate(match.id)}
                  >
                    {t('tricks.saveSharedTrick.addLibrary')}
                  </Button>
                </Group>
              )
            })}
          </>
        ) : matches.isSuccess ? (
          <>
            <Text size="sm">{t('tricks.saveSharedTrick.labelNotCommunity', { label })}</Text>
            <Group justify="flex-end">
              <Button loading={save.isPending} onClick={() => save.mutate(undefined)}>
                {t('tricks.copyLibrary')}
              </Button>
            </Group>
          </>
        ) : null}
      </Stack>
    </Modal>
  )
}
