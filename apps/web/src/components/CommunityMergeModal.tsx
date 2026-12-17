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

function MergePreview({ preview }: { preview: CommunityMergePreview }) {
  const { t } = useTranslation()
  const { source, target } = preview
  const descriptionsDiffer = source.description !== target.description
  const losesAnimation =
    source.animation && JSON.stringify(source.animation) !== JSON.stringify(target.animation)
  const affected = [
    { count: preview.links, label: t('shared.links', 'Links') },
    { count: preview.references, label: t('shared.references', 'References') },
    { count: preview.listEntries, label: t('community.listEntries', 'List entries') },
    { count: preview.practiceRecords, label: t('community.practiceRecords', 'Practice records') },
  ]

  return (
    <Stack gap="sm">
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
        {[
          { label: t('shared.keep', 'Keep'), trick: target },
          { label: t('community.mergeFrom', 'Merge from'), trick: source },
        ].map(({ label, trick }) => (
          <Stack key={label} gap={4} miw={0} style={{ overflowWrap: 'anywhere' }}>
            <Text size="xs" c="dimmed">
              {label}
            </Text>
            <Text fw={600}>{trickLabel(trick)}</Text>
            <Text size="sm">
              {trick.siteswap
                ? t('shared.siteswap2', 'Siteswap {{siteswap}}', { siteswap: trick.siteswap })
                : t('community.noSiteswap', 'No siteswap')}
              {trick.props != null ? (
                <>
                  {' '}
                  {t('shared.countProps', {
                    defaultValue_one: '{{count}} prop',
                    defaultValue_other: '{{count}} props',
                    count: trick.props,
                  })}
                </>
              ) : null}
              {trick.difficulty != null ? (
                <>
                  {' '}
                  {t('shared.difficultyNOfM', 'Difficulty {{n}}/{{m}}', {
                    n: trick.difficulty,
                    m: MAX_DIFFICULTY,
                  })}
                </>
              ) : null}
            </Text>
            {trick.publishedBy ? (
              <Text size="xs" c="dimmed">
                {t('community.publishedByPublishedBy', 'Published by @{{publishedBy}}', {
                  publishedBy: trick.publishedBy,
                })}
              </Text>
            ) : null}
            {descriptionsDiffer ? (
              <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
                {trick.description || t('community.noDescription', 'No description')}
              </Text>
            ) : null}
          </Stack>
        ))}
      </SimpleGrid>
      <Text size="sm">
        <Trans
          i18nKey="community.communityTrickMergeLinksSummary"
          values={{ target: trickLabel(target), source: trickLabel(source) }}
        />
      </Text>
      {source.description && descriptionsDiffer ? (
        <Text size="sm">
          {t(
            'community.theSourceDescriptionWillBeDropped',
            'The source description will be dropped.',
          )}
        </Text>
      ) : null}
      {losesAnimation ? (
        <Text size="sm">
          {t(
            'community.theSourcesCustomAnimationWillBeDropped',
            'The source’s custom animation will be dropped.',
          )}
        </Text>
      ) : null}
      <Stack gap={4}>
        <Text size="sm" fw={500}>
          {t('community.sourceRecordsAffected', 'Source records affected')}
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
          {t('shared.countListsAlreadyContainBothTricksThose', {
            defaultValue_one:
              '{{count}} list already contains both tricks. Those entries will be combined.',
            defaultValue_other:
              '{{count}} lists already contain both tricks. Those entries will be combined.',
            count: preview.combinedListEntries,
          })}
        </Text>
      ) : null}
      {preview.links > 0 || preview.references > 0 ? (
        <Text size="sm" c="dimmed">
          {t(
            'community.duplicateLinksAndReferencesAreCombined',
            'Duplicate links and references are combined. References that would point to the surviving trick itself are dropped.',
          )}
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
      title={t('community.mergeTrickLabel', 'Merge {{trickLabel}}', {
        trickLabel: trickLabel(trick),
      })}
      size={target ? 'md' : 'xl'}
    >
      {target ? (
        <Stack gap="sm">
          {preview.isPending ? (
            <Loader aria-label={t('community.loadingMergePreview', 'Loading merge preview')} />
          ) : null}
          <ErrorAlert
            error={preview.error}
            title={t('community.couldNotPreviewTheMerge', 'Could not preview the merge')}
          />
          {preview.data ? <MergePreview preview={preview.data} /> : null}
          <ErrorAlert
            error={merge.error}
            title={t('community.couldNotMergeTheTricks', 'Could not merge the tricks')}
          />
          <Group justify="space-between">
            <Button
              variant="default"
              onClick={() => {
                merge.reset()
                setTarget(null)
              }}
            >
              {t('common:back', 'Back')}
            </Button>
            <Button
              color={dangerColor}
              loading={merge.isPending}
              disabled={!preview.isSuccess || preview.isFetching}
              onClick={() => merge.mutate(target.id)}
            >
              {t('community.mergeTricks', 'Merge tricks')}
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
