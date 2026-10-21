import { Alert, Button, Group, Modal, Stack, Text, Textarea, TextInput } from '@mantine/core'
import { isNotEmpty, useForm } from '@mantine/form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { errorMessage } from '../api/auth'
import { createTemplate, templateQueries, type TemplateFields } from '../api/templates'
import type { PracticeTemplate } from '../api/types'
import { uuidv7 } from '../lib/uuid'
import { dangerColor } from '../colors'
import { ListIconSelect } from './ListIconSelect'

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
  const form = useForm({
    mode: 'uncontrolled',
    initialValues: {
      name: initial?.name ?? '',
      description: initial?.description ?? '',
      icon: initial?.icon ?? 'ListBullets',
    },
    validate: { name: isNotEmpty('Give the routine a name') },
    transformValues: (values): TemplateFields => ({
      name: values.name.trim(),
      description: values.description.trim(),
      icon: values.icon,
    }),
  })

  return (
    <form onSubmit={form.onSubmit(onSubmit)}>
      <Stack gap="xs">
        <TextInput
          label="Name"
          placeholder="Evening routine"
          data-autofocus
          withAsterisk
          key={form.key('name')}
          {...form.getInputProps('name')}
        />
        <Textarea
          label="Description"
          placeholder="Warmup, the two tricks I am learning, a cooldown"
          autosize
          minRows={2}
          key={form.key('description')}
          {...form.getInputProps('description')}
        />
        <ListIconSelect key={form.key('icon')} {...form.getInputProps('icon')} />
        {error ? (
          <Alert color={dangerColor} title="Could not save the template">
            {error}
          </Alert>
        ) : null}
        <Group justify="flex-end">
          <Button type="submit" loading={pending}>
            {submitLabel}
          </Button>
        </Group>
      </Stack>
    </form>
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
