import {
  Alert,
  Button,
  Group,
  Modal,
  Select,
  Stack,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { errorMessage } from '../api/auth'
import { createTemplate, templateQueries, type TemplateFields } from '../api/templates'
import type { PracticeTemplate } from '../api/types'
import { listIcons } from '../icons'
import { uuidv7 } from '../lib/uuid'
import { dangerColor } from '../colors'
import { ListIcon } from './ListIcon'

const digits = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine']

/** "NumberCircleSeven" reads as "Number 7", anything else is split into words. */
const iconLabel = (name: string) => {
  const digit = digits.indexOf(name.replace(/^NumberCircle/, ''))
  if (name.startsWith('NumberCircle') && digit >= 0) return `Number ${digit}`
  return name.replace(/([a-z])([A-Z])/g, '$1 $2')
}

const iconOptions = Object.keys(listIcons).map((name) => ({ value: name, label: iconLabel(name) }))

/** Name, description, and icon: used to create a template and to edit one. */
export function TemplateForm({
  initial,
  submitLabel,
  pending,
  error,
  onSubmit,
}: {
  initial?: Partial<TemplateFields>
  submitLabel: string
  pending: boolean
  error: string | null
  onSubmit: (fields: TemplateFields) => void
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [icon, setIcon] = useState<string | null>(initial?.icon ?? 'ListBullets')

  return (
    <Stack gap="xs">
      <TextInput
        label="Name"
        placeholder="Evening routine"
        value={name}
        onChange={(e) => setName(e.currentTarget.value)}
        data-autofocus
        required
      />
      <Textarea
        label="Description"
        placeholder="Warmup, the two tricks I am learning, a cooldown"
        autosize
        minRows={2}
        value={description}
        onChange={(e) => setDescription(e.currentTarget.value)}
      />
      <Select
        label="Icon"
        data={iconOptions}
        value={icon}
        onChange={setIcon}
        leftSection={<ListIcon name={icon} size={16} />}
        renderOption={({ option, checked }) => (
          <Group gap="xs" wrap="nowrap">
            <ListIcon name={option.value} size={16} />
            <Text size="sm" fw={checked ? 600 : undefined}>
              {option.label}
            </Text>
          </Group>
        )}
        allowDeselect={false}
      />
      {error ? (
        <Alert color={dangerColor} title="Could not save the template">
          {error}
        </Alert>
      ) : null}
      <Group justify="flex-end">
        <Button
          onClick={() =>
            onSubmit({ name: name.trim(), description: description.trim(), icon: icon ?? '' })
          }
          loading={pending}
          disabled={name.trim() === ''}
        >
          {submitLabel}
        </Button>
      </Group>
    </Stack>
  )
}

interface NewTemplateModalProps {
  opened: boolean
  onClose: () => void
  /** Copies the entries of this session's plan: "save as template". */
  fromSessionId?: string
  /** One trick entry per item of this list. */
  fromListId?: string
  onCreated?: (template: PracticeTemplate) => void
  title?: string
}

/**
 * Creates a template: by hand, from a session that went well, or from a
 * list. Seeding from either is a conversion, so the template is free to
 * diverge afterwards (docs/adr/0002).
 */
export function NewTemplateModal({
  opened,
  onClose,
  fromSessionId,
  fromListId,
  onCreated,
  title = 'New routine',
}: NewTemplateModalProps) {
  const queryClient = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  const create = useMutation({
    mutationFn: (fields: TemplateFields) =>
      createTemplate(uuidv7(), { ...fields, fromSessionId, fromListId }),
    onSuccess: (template) => {
      setError(null)
      queryClient.invalidateQueries({ queryKey: templateQueries.all() })
      onClose()
      onCreated?.(template)
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  return (
    <Modal opened={opened} onClose={onClose} title={title}>
      <Stack gap="xs">
        {fromSessionId ? (
          <Text size="sm" c="dimmed">
            The entries of this plan are copied into the routine, bars included. Changing one
            afterwards leaves the other alone.
          </Text>
        ) : null}
        <TemplateForm
          submitLabel="Create routine"
          pending={create.isPending}
          error={error}
          onSubmit={(f) => create.mutate(f)}
        />
      </Stack>
    </Modal>
  )
}
