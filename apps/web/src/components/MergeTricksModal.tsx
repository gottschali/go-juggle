import { Alert, Button, Group, Modal, Radio, Stack, Table, Text } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { errorMessage } from '../api/auth'
import { mergeTricks, trickLabel } from '../api/tricks'
import type { Trick } from '../api/types'
import { dangerColor } from '../colors'
import { MergeIcon } from '../icons'
import {
  conflictingFields,
  defaultPicks,
  fieldValues,
  mergedInput,
  mergeFields,
  type MergeField,
} from '../lib/trickMerge'
import { useIsMobile } from '../hooks/useIsMobile'

/** The trick to keep by default: the first one with a name, else the first. */
const defaultKeep = (tricks: Trick[]) => tricks.find((t) => t.name) ?? tricks[0]

/**
 * Merges tricks into one: the user picks which stays, and a value for
 * every field the tricks disagree on. Everything else (logs, goals, tags,
 * links, relations, list places, notes) moves to the kept trick, and the
 * others are deleted.
 */
export function MergeTricksModal({
  tricks,
  pattern,
  opened,
  onClose,
  onMerged,
}: {
  tricks: Trick[]
  /** The canonical rotation the tricks share, if they do: the default siteswap. */
  pattern?: string
  opened: boolean
  onClose: () => void
  onMerged?: (trick: Trick) => void
}) {
  // Too much to fit a centered box on a phone: full screen there.
  const fullScreen = useIsMobile()
  const queryClient = useQueryClient()
  const [keepId, setKeepId] = useState(() => defaultKeep(tricks).id)
  const keep = tricks.find((t) => t.id === keepId) ?? tricks[0]
  const [picks, setPicks] = useState(() => defaultPicks(tricks, keep, pattern))
  const [error, setError] = useState<string | null>(null)
  const conflicts = conflictingFields(tricks)

  const merge = useMutation({
    mutationFn: () =>
      mergeTricks(
        keep.id,
        tricks.filter((t) => t.id !== keep.id).map((t) => t.id),
        mergedInput(picks),
      ),
    onSuccess: (merged) => {
      setError(null)
      // Everything about the merged tricks moved: logs, goals, lists, tags, ...
      queryClient.invalidateQueries()
      onMerged?.(merged)
      onClose()
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  const pickKeep = (id: string) => {
    setKeepId(id)
    const next = tricks.find((t) => t.id === id)
    if (next) setPicks(defaultPicks(tricks, next, pattern))
  }
  const setPick = (field: MergeField, value: string) => {
    const options = fieldValues(tricks, field)
    setPicks((p) => ({ ...p, [field]: options.find((o) => String(o) === value) }))
  }

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={`Merge ${tricks.length} tricks`}
      size="lg"
      fullScreen={fullScreen}
    >
      <Stack gap="md">
        <Radio.Group
          label="Keep"
          description="The others' logs, goals, tags, links, relations, list places and notes move to it, and they are deleted."
          value={keep.id}
          onChange={pickKeep}
        >
          <Stack gap={4} mt={6}>
            {tricks.map((t) => (
              <Radio
                key={t.id}
                value={t.id}
                label={
                  <>
                    {trickLabel(t)}
                    {t.name && t.siteswap ? (
                      <Text span c="dimmed" size="sm">
                        {' '}
                        ({t.siteswap})
                      </Text>
                    ) : null}
                  </>
                }
              />
            ))}
          </Stack>
        </Radio.Group>

        {conflicts.length > 0 ? (
          <Stack gap={6}>
            <Text size="sm" fw={500}>
              The tricks disagree on{' '}
              {conflicts.length === 1 ? 'one field' : `${conflicts.length} fields`}: pick the merged
              trick's
            </Text>
            {conflicts.map((field) => (
              <Radio.Group
                key={field}
                label={mergeFields.find((f) => f.field === field)?.label}
                value={picks[field] == null ? null : String(picks[field])}
                onChange={(v) => setPick(field, v)}
              >
                <Stack gap={4} mt={4}>
                  {fieldValues(tricks, field).map((v) => (
                    <Radio key={String(v)} value={String(v)} label={String(v)} />
                  ))}
                </Stack>
              </Radio.Group>
            ))}
          </Stack>
        ) : null}

        <Table withRowBorders={false} verticalSpacing={2}>
          <Table.Tbody>
            {mergeFields
              .filter(({ field }) => picks[field] != null)
              .map(({ field, label }) => (
                <Table.Tr key={field}>
                  <Table.Td w={110}>
                    <Text size="xs" c="dimmed">
                      {label}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm" lineClamp={2}>
                      {String(picks[field])}
                    </Text>
                  </Table.Td>
                </Table.Tr>
              ))}
          </Table.Tbody>
        </Table>

        {error ? (
          <Alert color={dangerColor} title="Could not merge">
            {error}
          </Alert>
        ) : null}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            leftSection={<MergeIcon size={16} />}
            onClick={() => merge.mutate()}
            loading={merge.isPending}
          >
            Merge into {trickLabel(keep)}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
