import {
  ActionIcon,
  Alert,
  Button,
  Group,
  Loader,
  Modal,
  Stack,
  Text,
  Title,
  Tooltip,
} from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { BackIcon, DeleteIcon, EditIcon } from '../icons'
import { errorMessage } from '../api/auth'
import {
  addTemplateEntry,
  deleteTemplate,
  deleteTemplateEntry,
  moveTemplateEntry,
  setTemplateConstraints,
  templateQueries,
  type TemplateFields,
  updateTemplate,
  updateTemplateEntry,
} from '../api/templates'
import type { TemplateEntry } from '../api/types'
import { dangerColor } from '../colors'
import { invalidateConstraints } from '../lib/invalidate'
import { DeleteConfirmModal } from './DeleteConfirmModal'
import { ListIcon } from './ListIcon'
import { PlanEntryList, type PlanEntryApi } from './PlanEntryList'
import { StampTemplateButton } from './StampTemplateButton'
import { TemplateForm } from './TemplateForm'
import { TrainingConstraints } from './TrainingConstraints'

/**
 * A routine's page: its entries in the order the session runs them, each
 * with the bar it asks for. The same editor as a plan's, minus the
 * progress: a routine has no session to read logs from (docs/adr/0002).
 */
export function TemplateDetail({
  templateId,
  onBack,
  onDeleted,
}: {
  templateId: string
  onBack: () => void
  onDeleted: () => void
}) {
  const queryClient = useQueryClient()
  const templateQuery = useQuery(templateQueries.detail(templateId))
  const entriesKey = templateQueries.entries(templateId).queryKey
  const entriesQuery = useQuery(templateQueries.entries(templateId))
  const [editing, setEditing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const template = templateQuery.data

  const save = useMutation({
    mutationFn: (fields: TemplateFields) => updateTemplate(templateId, fields),
    onSuccess: () => {
      setError(null)
      setEditing(false)
      queryClient.invalidateQueries({ queryKey: templateQueries.all() })
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  const remove = async () => {
    await deleteTemplate(templateId)
    queryClient.invalidateQueries({ queryKey: templateQueries.all() })
    onDeleted()
  }

  const api: PlanEntryApi<TemplateEntry> = {
    add: (input) => addTemplateEntry(templateId, input),
    update: updateTemplateEntry,
    move: moveTemplateEntry,
    remove: deleteTemplateEntry,
  }

  if (templateQuery.isLoading) return <Loader />

  return (
    <Stack gap="md">
      <Group justify="space-between" wrap="nowrap">
        <Group gap="xs" wrap="nowrap" miw={0}>
          <ActionIcon aria-label="Back" onClick={onBack}>
            <BackIcon size={16} />
          </ActionIcon>
          <ListIcon name={template?.icon} size={18} />
          <Title order={4}>{template?.name ?? 'Routine'}</Title>
        </Group>
        {template ? (
          <Group gap="xs" wrap="nowrap">
            <Button
              size="xs"
              variant="subtle"
              leftSection={<EditIcon size={14} />}
              onClick={() => setEditing(true)}
            >
              Edit
            </Button>
            <StampTemplateButton templateId={template.id} />
            <Tooltip label="Delete this routine">
              <ActionIcon
                color={dangerColor}
                aria-label="Delete routine"
                onClick={() => setConfirming(true)}
              >
                <DeleteIcon size={16} />
              </ActionIcon>
            </Tooltip>
          </Group>
        ) : null}
      </Group>

      {templateQuery.error ? (
        <Alert color={dangerColor} title="Unable to load this routine">
          {(templateQuery.error as Error).message}
        </Alert>
      ) : null}

      {template?.description ? <Text size="sm">{template.description}</Text> : null}

      {template ? (
        <TrainingConstraints
          value={template.constraints}
          onSave={async (constraints) => {
            await setTemplateConstraints(template.id, constraints)
            invalidateConstraints(queryClient)
          }}
          description="Every plan made from this routine starts with these constraints."
        />
      ) : null}

      {entriesQuery.isLoading ? (
        <Loader />
      ) : (
        <PlanEntryList
          entries={entriesQuery.data ?? []}
          queryKey={entriesKey}
          api={api}
          emptyText="Nothing in this routine yet. Add the tricks it runs through, in order."
          constraints={template?.constraints}
        />
      )}

      {template ? (
        <>
          <Modal opened={editing} onClose={() => setEditing(false)} title="Edit routine">
            <TemplateForm
              initial={{
                name: template.name,
                description: template.description ?? undefined,
                icon: template.icon ?? undefined,
              }}
              submitLabel="Save"
              pending={save.isPending}
              error={error}
              onSubmit={(fields) => save.mutate(fields)}
            />
          </Modal>
          <DeleteConfirmModal
            opened={confirming}
            onClose={() => setConfirming(false)}
            what="this routine"
            onConfirm={remove}
          >
            <Text size="sm">
              {template.name}, with its entries. The sessions already stamped from it keep their
              plans.
            </Text>
          </DeleteConfirmModal>
        </>
      ) : null}
    </Stack>
  )
}
