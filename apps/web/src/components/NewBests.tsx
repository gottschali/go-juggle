import { Button, Group, Paper, Stack, Text } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { confirmBest, deletePracticeLog } from '../api/practice'
import type { PracticeLog, Trick } from '../api/types'
import { useTrickName } from '../hooks/useTrickName'
import { formatLogValue } from '../lib/duration'
import { invalidateRecording } from '../lib/invalidate'
import { highestUnconfirmed } from '../lib/newBests'
import { DeleteConfirmModal } from './DeleteConfirmModal'
import { EditLogModal } from './EditLogModal'
import { ErrorText } from './ErrorAlert'

/**
 * Asks about the runs a watch counted as new bests, one question per trick:
 * the highest, which stands for the lower ones. A watch can be off by a few
 * catches or take two runs for one, so none is a best until it is confirmed.
 */
export function NewBests({
  logs,
  tricks,
}: {
  logs: PracticeLog[]
  tricks: ReadonlyMap<string, Trick>
}) {
  const { t } = useTranslation()
  const bests = highestUnconfirmed(logs)
  if (bests.length === 0) return null
  return (
    <Stack gap="xs">
      <Stack gap={0}>
        <Text size="sm" fw={500}>
          {t('watch.best.title')}
        </Text>
        <Text size="sm" c="dimmed">
          {t('watch.best.explain')}
        </Text>
      </Stack>
      {bests.map((log) => (
        <NewBest key={log.id} log={log} trick={tricks.get(log.trickId)} />
      ))}
    </Stack>
  )
}

function NewBest({ log, trick }: { log: PracticeLog; trick?: Trick }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const name = useTrickName(log, trick)
  const [open, setOpen] = useState<'edit' | 'delete' | null>(null)
  const confirm = useMutation({
    mutationFn: () => confirmBest(log.id),
    onSuccess: () => invalidateRecording(queryClient),
    meta: { showsError: true },
  })
  return (
    <Paper p="sm" radius="md">
      <Stack gap="xs">
        <Text size="sm">
          {t('watch.best.question', { trick: name, value: formatLogValue(log) })}
        </Text>
        <Group gap="xs">
          <Button size="xs" onClick={() => confirm.mutate()} loading={confirm.isPending}>
            {t('watch.best.confirm')}
          </Button>
          <Button size="xs" variant="default" onClick={() => setOpen('edit')}>
            {t('watch.best.correct')}
          </Button>
          <Button size="xs" variant="subtle" onClick={() => setOpen('delete')}>
            {t('common.delete')}
          </Button>
        </Group>
        <ErrorText error={confirm.error} />
      </Stack>
      {open === 'edit' ? <EditLogModal log={log} opened onClose={() => setOpen(null)} /> : null}
      <DeleteConfirmModal
        opened={open === 'delete'}
        onClose={() => setOpen(null)}
        what={t('watch.best.run')}
        onConfirm={async () => {
          await deletePracticeLog(log.id)
          invalidateRecording(queryClient)
        }}
      >
        <Text size="sm">
          {t('watch.best.deleteRun', { trick: name, value: formatLogValue(log) })}
        </Text>
      </DeleteConfirmModal>
    </Paper>
  )
}
