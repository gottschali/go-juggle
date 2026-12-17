import { Anchor, Button, Group, Modal, Stack, Text } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { setTrickLibraryArchived, trickLabel, trickQueries } from '../api/tricks'
import { invalidateTrickLibrary } from '../lib/invalidate'
import { trickHref } from '../lib/routes'
import { ErrorAlert } from './ErrorAlert'
import { useTranslation } from 'react-i18next'
import { loadingText, capitalizeFirst, failedText, lowercaseFirst } from '../lib/translationText'

/** Opens archived tricks from the library and restores them to the active list. */
export function TrickArchiveModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const archive = useQuery(trickQueries.archive())
  const queryClient = useQueryClient()
  const restore = useMutation({
    mutationFn: (id: string) => setTrickLibraryArchived(id, false),
    onSuccess: (entry, id) => {
      queryClient.setQueryData(trickQueries.libraryEntry(id).queryKey, entry)
      queryClient.setQueryData(trickQueries.archive().queryKey, (tricks) =>
        tricks?.filter((trick) => trick.id !== id),
      )
      invalidateTrickLibrary(queryClient)
    },
  })
  return (
    <Modal opened onClose={onClose} title={capitalizeFirst(t('tricks.archive.archivedTricks'))}>
      <Stack gap="sm">
        <ErrorAlert
          error={archive.error}
          title={failedText('load', t('tricks.archive.archivedTricks'))}
        />
        <ErrorAlert error={restore.error} title={t('tricks.archive.restoreTrickFailed')} />
        {archive.isPending && (
          <Text size="sm">{loadingText(t('tricks.archive.archivedTricks'))}</Text>
        )}
        {archive.data?.length === 0 && (
          <Text size="sm">
            {t('tricks.collectionEmpty', {
              collection: lowercaseFirst(t('tricks.detail.archive')),
            })}
          </Text>
        )}
        {archive.data?.map((trick) => (
          <Group key={trick.id} justify="space-between">
            <Anchor component={Link} to={trickHref(trick.id)} style={{ overflowWrap: 'anywhere' }}>
              {trickLabel(trick)}
            </Anchor>
            <Button
              variant="default"
              size="xs"
              aria-label={t('tricks.archive.restoreTrickLabel', {
                trickLabel: trickLabel(trick),
              })}
              loading={restore.isPending && restore.variables === trick.id}
              disabled={restore.isPending}
              onClick={() => restore.mutate(trick.id)}
            >
              {t('tricks.restore')}
            </Button>
          </Group>
        ))}
      </Stack>
    </Modal>
  )
}
