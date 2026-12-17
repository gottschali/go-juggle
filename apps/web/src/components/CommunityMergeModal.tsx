import { Button, Group, Loader, Modal, SimpleGrid, Stack, Text } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  moderateCommunityMerge,
  trickLabel,
  trickQueries,
  type CommunityCatalogFilters,
  defaultCommunityFilters,
} from '../api/tricks'
import type { CommunityMergePreview, Trick } from '../api/types'
import { dangerColor } from '../colors'
import { trickHref } from '../lib/routes'
import { CommunityCatalogPanel } from './CommunityCatalogPanel'
import { ErrorAlert } from './ErrorAlert'
import { Trans, useTranslation } from 'react-i18next'
import { MAX_DIFFICULTY } from '../lib/trickFilter'
import { noun } from '../lib/noun'
import { loadingText, failedText } from '../lib/translationText'

function MergePreview({ preview }: { preview: CommunityMergePreview }) {
  const { t } = useTranslation()
  const { source, target } = preview
  const descriptionsDiffer = source.description !== target.description
  const losesAnimation =
    source.animation && JSON.stringify(source.animation) !== JSON.stringify(target.animation)
  const affected = [
    { count: preview.links, label: noun('link', 2, 'title') },
    { count: preview.references, label: t('common.references') },
    { count: preview.listEntries, label: t('tricks.communityMerge.listEntries') },
    { count: preview.practiceRecords, label: t('tricks.communityMerge.practiceRecords') },
  ]

  return (
    <Stack gap="sm">
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
        {[
          { label: t('tricks.keep'), trick: target },
          { label: t('tricks.communityMerge.merge'), trick: source },
        ].map(({ label, trick }) => (
          <Stack key={label} gap={4} miw={0} style={{ overflowWrap: 'anywhere' }}>
            <Text size="xs" c="dimmed">
              {label}
            </Text>
            <Text fw={600}>{trickLabel(trick)}</Text>
            <Text size="sm">
              {trick.siteswap
                ? t('tricks.siteswap', { siteswap: trick.siteswap })
                : t('tricks.communityMerge.noSiteswap')}
              {trick.props != null ? <> {t('common.countProps', { count: trick.props })}</> : null}
              {trick.difficulty != null ? (
                <>
                  {' '}
                  {t('common.difficultyNM', {
                    n: trick.difficulty,
                    m: MAX_DIFFICULTY,
                  })}
                </>
              ) : null}
            </Text>
            {trick.publishedBy ? (
              <Text size="xs" c="dimmed">
                {t('tricks.communityMerge.publishedPublishedBy', {
                  publishedBy: trick.publishedBy,
                })}
              </Text>
            ) : null}
            {descriptionsDiffer ? (
              <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
                {trick.description || t('tricks.communityMerge.noDescription')}
              </Text>
            ) : null}
          </Stack>
        ))}
      </SimpleGrid>
      <Text size="sm">
        <Trans
          i18nKey="tricks.communityMerge.targetKeepsCatalog"
          values={{ target: trickLabel(target), source: trickLabel(source) }}
        />
      </Text>
      {source.description && descriptionsDiffer ? (
        <Text size="sm">{t('tricks.communityMerge.sourceDescriptionDropped')}</Text>
      ) : null}
      {losesAnimation ? (
        <Text size="sm">{t('tricks.communityMerge.sourcesCustomAnimation')}</Text>
      ) : null}
      <Stack gap={4}>
        <Text size="sm" fw={500}>
          {t('tricks.communityMerge.sourceRecordsAffected')}
        </Text>
        {affected.map(({ count, label }) => (
          <Group key={label} justify="space-between">
            <Text size="sm">{label}</Text>
            <Text size="sm" fw={500}>
              {count}
            </Text>
          </Group>
        ))}
      </Stack>
      {preview.combinedListEntries > 0 ? (
        <Text size="sm" c="dimmed">
          {t('tricks.communityMerge.countListsAlready', { count: preview.combinedListEntries })}
        </Text>
      ) : null}
      {preview.links > 0 || preview.references > 0 ? (
        <Text size="sm" c="dimmed">
          {t('tricks.communityMerge.duplicateLinksReferences')}
        </Text>
      ) : null}
    </Stack>
  )
}

/** Lets a moderator choose the community entry that survives a merge. */
export function CommunityMergeModal({ trick, onClose }: { trick: Trick; onClose: () => void }) {
  const { t } = useTranslation()
  const [target, setTarget] = useState<Trick | null>(null)
  const preview = useQuery(trickQueries.communityMergePreview(trick.id, target?.id ?? null))
  const [filters, setFilters] = useState<CommunityCatalogFilters>({
    ...defaultCommunityFilters,
    props: trick.props ? [trick.props] : [],
  })
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const merge = useMutation({
    meta: { showsError: true },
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
      title={t('tricks.communityMerge.mergeTrickLabel', {
        trickLabel: trickLabel(trick),
      })}
      size={target ? 'md' : 'xl'}
    >
      {target ? (
        <Stack gap="sm">
          {preview.isPending ? (
            <Loader aria-label={loadingText(t('tricks.communityMerge.mergePreview'))} />
          ) : null}
          <ErrorAlert error={preview.error} title={t('tricks.communityMerge.previewMergeFailed')} />
          {preview.data ? <MergePreview preview={preview.data} /> : null}
          <ErrorAlert error={merge.error} title={failedText('merge', t('tricks.theTricks'))} />
          <Group justify="space-between">
            <Button
              variant="default"
              onClick={() => {
                merge.reset()
                setTarget(null)
              }}
            >
              {t('common.back')}
            </Button>
            <Button
              color={dangerColor}
              loading={merge.isPending}
              disabled={!preview.isSuccess || preview.isFetching}
              onClick={() => merge.mutate(target.id)}
            >
              {t('tricks.communityMerge.mergeTricks')}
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
