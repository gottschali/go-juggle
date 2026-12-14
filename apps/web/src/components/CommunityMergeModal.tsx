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

function MergePreview({ preview }: { preview: CommunityMergePreview }) {
  const { source, target } = preview
  const descriptionsDiffer = source.description !== target.description
  const losesAnimation =
    source.animation && JSON.stringify(source.animation) !== JSON.stringify(target.animation)
  const affected = [
    { count: preview.links, label: 'Links' },
    { count: preview.references, label: 'References' },
    { count: preview.listEntries, label: 'List entries' },
    { count: preview.practiceRecords, label: 'Practice records' },
  ]

  return (
    <Stack gap="sm">
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
        {[
          { label: 'Keep', trick: target },
          { label: 'Merge from', trick: source },
        ].map(({ label, trick }) => (
          <Stack key={label} gap={4} miw={0} style={{ overflowWrap: 'anywhere' }}>
            <Text size="xs" c="dimmed">
              {label}
            </Text>
            <Text fw={600}>{trickLabel(trick)}</Text>
            <Text size="sm">
              {trick.siteswap ? `Siteswap ${trick.siteswap}` : 'No siteswap'}
              {trick.props != null ? ` · ${trick.props} props` : ''}
              {trick.difficulty != null ? ` · Difficulty ${trick.difficulty}` : ''}
            </Text>
            {trick.publishedBy ? (
              <Text size="xs" c="dimmed">
                Published by @{trick.publishedBy}
              </Text>
            ) : null}
            {descriptionsDiffer ? (
              <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
                {trick.description || 'No description'}
              </Text>
            ) : null}
          </Stack>
        ))}
      </SimpleGrid>
      <Text size="sm">
        {trickLabel(target)} keeps its catalog details and publication credit. Old links to{' '}
        {trickLabel(source)} open the surviving trick.
      </Text>
      {source.description && descriptionsDiffer ? (
        <Text size="sm">The source description will be dropped.</Text>
      ) : null}
      {losesAnimation ? (
        <Text size="sm">The source’s custom animation will be dropped.</Text>
      ) : null}
      <Stack gap={4}>
        <Text size="sm" fw={500}>
          Source records affected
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
          {preview.combinedListEntries}{' '}
          {preview.combinedListEntries === 1 ? 'list already contains' : 'lists already contain'}{' '}
          both tricks. Those entries will be combined.
        </Text>
      ) : null}
      {preview.links > 0 || preview.references > 0 ? (
        <Text size="sm" c="dimmed">
          Duplicate links and references are combined. References that would point to the surviving
          trick itself are dropped.
        </Text>
      ) : null}
    </Stack>
  )
}

/** Lets a moderator choose the community entry that survives a merge. */
export function CommunityMergeModal({ trick, onClose }: { trick: Trick; onClose: () => void }) {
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
      title={`Merge ${trickLabel(trick)}`}
      size={target ? 'md' : 'xl'}
    >
      {target ? (
        <Stack gap="sm">
          {preview.isPending ? <Loader aria-label="Loading merge preview" /> : null}
          <ErrorAlert error={preview.error} title="Could not preview the merge" />
          {preview.data ? <MergePreview preview={preview.data} /> : null}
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
              disabled={!preview.isSuccess || preview.isFetching}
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
