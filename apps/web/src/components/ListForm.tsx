import {
  Button,
  Group,
  Modal,
  SegmentedControl,
  Stack,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core'
import { isNotEmpty, useForm } from '@mantine/form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ErrorAlert } from './ErrorAlert'
import { createList, listQueries, type ListFields } from '../api/lists'
import type { TrickList } from '../api/types'
import { listIcons } from '../iconSets'
import { useIsGuest } from '../hooks/useIsGuest'
import { isSingleGrapheme } from '../lib/text'
import { uuidv7 } from '../lib/uuid'
import { ListIconSelect } from './ListIconSelect'
import { PropSelect } from './PropPicker'
import type { PropKind } from '../lib/props'
import { useTranslation } from 'react-i18next'
import { noun } from '../lib/noun'
import i18next from 'i18next'
import { failedText } from '../lib/translationText'

/** What a list form starts from: an existing list, or suggestions for a new one. */
export interface ListFormInitial {
  name?: string
  description?: string | null
  icon?: string | null
  visibility?: ListFields['visibility']
  prop?: PropKind | null
}

/** Name, description, icon, and visibility: used to create a list and to edit one. */
export function ListForm({
  initial,
  submitLabel,
  pending,
  error,
  onSubmit,
}: {
  initial?: ListFormInitial
  submitLabel: string
  pending: boolean
  /** The save's failure (its mutation's `error`), shown above the button. */
  error: unknown
  onSubmit: (fields: ListFields) => void
}) {
  const { t } = useTranslation()
  const isGuest = useIsGuest()
  const initialIcon = initial?.icon ?? ''
  // One field or the other: an emoji is shown as it is, a name picks one
  // of the app's icons.
  const initialEmoji =
    initialIcon && !listIcons[initialIcon] && isSingleGrapheme(initialIcon) ? initialIcon : ''
  const form = useForm({
    mode: 'uncontrolled',
    initialValues: {
      name: initial?.name ?? '',
      description: initial?.description ?? '',
      icon: initialEmoji ? 'ListBullets' : initialIcon || 'ListBullets',
      emoji: initialEmoji,
      visibility: initial?.visibility ?? ('private' as ListFields['visibility']),
      prop: initial?.prop ?? (null as PropKind | null),
    },
    validate: {
      name: isNotEmpty(t('lists.giveListName')),
      emoji: (value) =>
        value.trim() !== '' && !isSingleGrapheme(value.trim()) ? t('lists.emojiCharacter') : null,
    },
    validateInputOnChange: ['emoji'],
    transformValues: (values): ListFields => ({
      name: values.name.trim(),
      description: values.description.trim(),
      icon: values.emoji.trim() || values.icon,
      visibility: values.visibility,
      prop: values.prop ?? undefined,
    }),
  })
  const usingEmoji = form.useWatchValue('emoji').trim() !== ''
  const visibility = form.useWatchValue('visibility')
  const prop = form.useWatchValue('prop')

  return (
    <form onSubmit={form.onSubmit(onSubmit)}>
      <Stack gap="xs">
        <TextInput
          label={t('common.name')}
          data-autofocus
          withAsterisk
          key={form.key('name')}
          {...form.getInputProps('name')}
        />
        <Textarea
          label={t('common.description')}
          autosize
          minRows={2}
          key={form.key('description')}
          {...form.getInputProps('description')}
        />
        <Group gap="xs" align="flex-start" wrap="nowrap">
          <ListIconSelect
            key={form.key('icon')}
            {...form.getInputProps('icon')}
            disabled={usingEmoji}
            flex={1}
          />
          <TextInput
            label={t('lists.emoji')}
            placeholder="🎯"
            key={form.key('emoji')}
            {...form.getInputProps('emoji')}
            w={110}
            styles={{ input: { textAlign: 'center', fontSize: 18 } }}
          />
        </Group>
        <PropSelect value={prop} onChange={(value) => form.setFieldValue('prop', value)} />
        <Stack gap={2}>
          <Text size="sm" fw={500}>
            {t('lists.visibility')}
          </Text>
          <SegmentedControl
            size="xs"
            key={form.key('visibility')}
            {...form.getInputProps('visibility', { withError: false })}
            data={[
              { value: 'private', label: t('common.private') },
              {
                value: 'shared',
                label: t('lists.sharedLink'),
                disabled: isGuest,
              },
              { value: 'public', label: t('common.public'), disabled: isGuest },
            ]}
          />
          <Text size="xs" c="dimmed">
            {visibility === 'public'
              ? t('lists.anyoneFindSave')
              : visibility === 'shared'
                ? t('lists.anyoneListsLink')
                : isGuest
                  ? t('lists.seeListAdd')
                  : t('common.onlyYouCanSee', { noun: noun('list') })}
          </Text>
        </Stack>
        <ErrorAlert error={error} title={failedText('save', noun('list'))} />
        <Group justify="flex-end">
          <Button type="submit" loading={pending}>
            {submitLabel}
          </Button>
        </Group>
      </Stack>
    </form>
  )
}

interface NewListModalProps {
  opened: boolean
  onClose: () => void
  /** Runs once the list exists, before the modal closes: e.g. putting the item being saved on it. */
  onCreated?: (list: TrickList) => Promise<unknown> | void
  /** Suggested name, description, ... */
  initial?: ListFormInitial
  submitLabel?: string
}

/**
 * Creates a list with the full list form, from the Trick Lists page or
 * straight from a "Save to list" menu (which puts the item on it too).
 */
export function NewListModal({
  opened,
  onClose,
  onCreated,
  initial,
  submitLabel = i18next.t('common.createEntity', {
    entity: noun('list', 1),
  }),
}: NewListModalProps) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const create = useMutation({
    mutationFn: async (fields: ListFields) => {
      const list = await createList(uuidv7(), fields)
      await onCreated?.(list)
      return list
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: listQueries.all() })
      onClose()
    },
    meta: { showsError: true },
  })

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t('common.newEntity', { entity: noun('list', 1) })}
    >
      <ListForm
        initial={initial}
        submitLabel={submitLabel}
        pending={create.isPending}
        error={create.error}
        onSubmit={(f) => create.mutate(f)}
      />
    </Modal>
  )
}
