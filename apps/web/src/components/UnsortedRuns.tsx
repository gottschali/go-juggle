import { Anchor, Button, Group, Menu, Paper, Stack, Text } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'
import { Link } from 'react-router-dom'
import { discardRuns, practiceQueries, sortRuns } from '../api/practice'
import { trickLabel } from '../api/tricks'
import type { UnsortedRuns as RunGroup } from '../api/types'
import { dangerMenuItemProps } from '../colors'
import { DeleteIcon, SmartwatchIcon } from '../icons'
import { formatMetricValue } from '../lib/duration'
import { invalidateRecording } from '../lib/invalidate'
import { propLabels } from '../lib/props'
import { sessionHref } from '../lib/routes'
import { DeleteConfirmModal } from './DeleteConfirmModal'
import { ErrorText } from './ErrorAlert'
import { MoreActionsMenu } from './MoreActionsMenu'
import { TrickPicker } from './TrickPicker'

/**
 * The runs of a recorded session whose trick the watch did not know, in
 * groups that say the same about it. Each group is logged for a trick, the
 * suggested one with a tap, or thrown away.
 */
export function UnsortedRuns({ sessionId }: { sessionId: string }) {
  const { t } = useTranslation()
  const groups = useQuery(practiceQueries.unsortedRuns()).data?.filter(
    (group) => group.sessionId === sessionId,
  )
  if (!groups?.length) return null
  return (
    <Stack gap="xs">
      <Stack gap={0}>
        <Text size="sm" fw={500}>
          {t('watch.runs.title')}
        </Text>
        <Text size="sm" c="dimmed">
          {t('watch.runs.explain')}
        </Text>
      </Stack>
      {groups.map((group) => (
        <UnsortedGroup key={group.runs[0].n} group={group} />
      ))}
    </Stack>
  )
}

/** What the runs measured, by kind: "20, 29 catches with one hand, 21s". */
function runValues(runs: RunGroup['runs']): string {
  const catches = runs.flatMap((run) => run.catches ?? [])
  const handCatches = runs.flatMap((run) => (run.catches == null ? (run.handCatches ?? []) : []))
  const timed = runs.filter((run) => run.catches == null && run.handCatches == null)
  // The plural follows the last number, the one the word stands beside.
  const counted = (values: number[]) => ({ values: values.join(', '), count: values.at(-1) })
  return [
    catches.length > 0 && i18next.t('watch.runs.catches', counted(catches)),
    handCatches.length > 0 && i18next.t('watch.runs.handCatches', counted(handCatches)),
    ...timed.map((run) => formatMetricValue('duration', run.seconds ?? 0)),
  ]
    .filter(Boolean)
    .join(', ')
}

function UnsortedGroup({ group }: { group: RunGroup }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [choosing, setChoosing] = useState(!group.suggestion)
  const [discarding, setDiscarding] = useState(false)
  const numbers = group.runs.map((run) => run.n)
  const sort = useMutation({
    mutationFn: (trickId: string) => sortRuns(group.sessionId, numbers, trickId),
    onSuccess: () => invalidateRecording(queryClient),
    meta: { showsError: true },
  })
  const name = group.name || group.siteswap || t('watch.runs.unnamed')
  const what = [
    group.siteswap !== name && group.siteswap,
    group.props > 0 && t('common.countProps', { count: group.props }),
    group.prop && propLabels[group.prop],
  ].filter(Boolean)
  return (
    <Paper p="sm" radius="md">
      <Stack gap="xs">
        <Group justify="space-between" wrap="nowrap" align="flex-start">
          <Stack gap={0} miw={0}>
            <Text size="sm" fw={500}>
              {name}
            </Text>
            {what.length > 0 ? (
              <Text size="xs" c="dimmed">
                {what.join(', ')}
              </Text>
            ) : null}
            <Text size="sm">{runValues(group.runs)}</Text>
          </Stack>
          <MoreActionsMenu label={name} compact>
            <Menu.Item
              {...dangerMenuItemProps}
              leftSection={<DeleteIcon size={14} />}
              onClick={() => setDiscarding(true)}
            >
              {t('common.discard')}
            </Menu.Item>
          </MoreActionsMenu>
        </Group>
        {group.suggestion && !choosing ? (
          <Group gap="xs">
            <Button
              size="xs"
              onClick={() => sort.mutate(group.suggestion!.id)}
              loading={sort.isPending}
            >
              {t('watch.runs.logAs', { trick: trickLabel(group.suggestion, group.prop) })}
            </Button>
            <Button size="xs" variant="subtle" onClick={() => setChoosing(true)}>
              {t('watch.runs.otherTrick')}
            </Button>
          </Group>
        ) : (
          <TrickPicker value="" onChange={(id) => id && sort.mutate(id)} />
        )}
        <ErrorText error={sort.error} />
      </Stack>
      <DeleteConfirmModal
        opened={discarding}
        onClose={() => setDiscarding(false)}
        what={t('watch.runs.countRuns', { count: numbers.length })}
        onConfirm={async () => {
          await discardRuns(group.sessionId, numbers)
          invalidateRecording(queryClient)
        }}
      />
    </Paper>
  )
}

/** On the practice log's front page: the way to the session with unsorted runs. */
export function UnsortedRunsNote() {
  const { t } = useTranslation()
  const groups = useQuery(practiceQueries.unsortedRuns()).data
  if (!groups?.length) return null
  const count = groups.reduce((n, group) => n + group.runs.length, 0)
  return (
    <Group gap="xs" wrap="nowrap">
      <SmartwatchIcon size={18} aria-hidden style={{ flexShrink: 0 }} />
      <Text size="sm">
        {t('watch.runs.waiting', { count })}{' '}
        <Anchor component={Link} to={sessionHref(groups[0].sessionId)} inherit>
          {t('watch.runs.sortThem')}
        </Anchor>
      </Text>
    </Group>
  )
}
