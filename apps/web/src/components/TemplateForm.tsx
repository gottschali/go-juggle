import { Button, Group, Modal, Stack, Text, Textarea, TextInput } from '@mantine/core'
import { isNotEmpty, useForm } from '@mantine/form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ErrorAlert } from './ErrorAlert'
import { createTemplate, templateQueries, type TemplateFields } from '../api/templates'
import type { PracticeTemplate } from '../api/types'
import { uuidv7 } from '../lib/uuid'
import { ListIconSelect } from './ListIconSelect'
import { useTranslation } from 'react-i18next'
import { noun } from '../lib/noun'
import i18next from 'i18next'
import { failedText } from '../lib/translationText'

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
  /** The save's failure (its mutation's `error`), shown above the button. */
  error: unknown
  onSubmit: (fields: TemplateFields) => void
}) {
  const { t } = useTranslation()
  const form = useForm({
    mode: 'uncontrolled',
    initialValues: {
      name: initial?.name ?? '',
      description: initial?.description ?? '',
      icon: initial?.icon ?? 'ListBullets',
    },
    validate: { name: isNotEmpty(t('plans.template.giveRoutineName')) },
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
          label={t('common.name')}
          placeholder={t('plans.template.eveningRoutine')}
          data-autofocus
          withAsterisk
          key={form.key('name')}
          {...form.getInputProps('name')}
        />
        <Textarea
          label={t('common.description')}
          placeholder={t('plans.template.warmupTwoTricks')}
          autosize
          minRows={2}
          key={form.key('description')}
          {...form.getInputProps('description')}
        />
        <ListIconSelect key={form.key('icon')} {...form.getInputProps('icon')} />
        <ErrorAlert error={error} title={failedText('save', t('plans.template.theTemplate'))} />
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
 * diverge afterwards.
 */
export function NewTemplateModal({
  opened,
  onClose,
  fromSessionId,
  fromListId,
  onCreated,
  title = i18next.t('common.newEntity', { entity: noun('routine', 1) }),
}: NewTemplateModalProps) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const create = useMutation({
    mutationFn: (fields: TemplateFields) =>
      createTemplate(uuidv7(), { ...fields, fromSessionId, fromListId }),
    onSuccess: (template) => {
      queryClient.invalidateQueries({ queryKey: templateQueries.all() })
      onClose()
      onCreated?.(template)
    },
    meta: { showsError: true, startsGuest: true },
  })

  return (
    <Modal opened={opened} onClose={onClose} title={title}>
      <Stack gap="xs">
        {fromSessionId ? (
          <Text size="sm" c="dimmed">
            {t('plans.template.entriesPlanCopied')}
          </Text>
        ) : null}
        <TemplateForm
          submitLabel={t('common.createEntity', {
            entity: noun('routine', 1),
          })}
          pending={create.isPending}
          error={create.error}
          onSubmit={(f) => create.mutate(f)}
        />
      </Stack>
    </Modal>
  )
}
