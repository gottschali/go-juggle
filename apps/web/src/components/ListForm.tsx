import {
  Alert,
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
import { useState } from 'react'
import { errorMessage } from '../api/auth'
import { createList, listQueries, type ListFields } from '../api/lists'
import type { TrickList } from '../api/types'
import { listIcons } from '../icons'
import { isSingleGrapheme } from '../lib/text'
import { uuidv7 } from '../lib/uuid'
import { ListIconSelect } from './ListIconSelect'
import { dangerColor } from '../colors'

/** What a list form starts from: an existing list, or suggestions for a new one. */
export interface ListFormInitial {
  name?: string
  description?: string | null
  icon?: string | null
  visibility?: ListFields['visibility']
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
  error: string | null
  onSubmit: (fields: ListFields) => void
}) {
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
    },
    validate: {
      name: isNotEmpty('Give the list a name'),
      emoji: (value) =>
        value.trim() !== '' && !isSingleGrapheme(value.trim()) ? 'One emoji or character' : null,
    },
    validateInputOnChange: ['emoji'],
    transformValues: (values): ListFields => ({
      name: values.name.trim(),
      description: values.description.trim(),
      icon: values.emoji.trim() || values.icon,
      visibility: values.visibility,
    }),
  })
  const usingEmoji = form.useWatchValue('emoji').trim() !== ''
  const visibility = form.useWatchValue('visibility')

  return (
    <form onSubmit={form.onSubmit(onSubmit)}>
      <Stack gap="xs">
        <TextInput
          label="Name"
          data-autofocus
          withAsterisk
          key={form.key('name')}
          {...form.getInputProps('name')}
        />
        <Textarea
          label="Description"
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
            label="Or an emoji"
            placeholder="🎯"
            key={form.key('emoji')}
            {...form.getInputProps('emoji')}
            w={110}
            styles={{ input: { textAlign: 'center', fontSize: 18 } }}
          />
        </Group>
        <Stack gap={2}>
          <Text size="sm" fw={500}>
            Visibility
          </Text>
          <SegmentedControl
            size="xs"
            key={form.key('visibility')}
            {...form.getInputProps('visibility', { withError: false })}
            data={[
              { value: 'private', label: 'Private' },
              { value: 'shared', label: 'Shared by link' },
              { value: 'public', label: 'Public' },
            ]}
          />
          <Text size="xs" c="dimmed">
            {visibility === 'public'
              ? 'Anyone can find this list, see the tricks and goals on it, and follow or fork it.'
              : visibility === 'shared'
                ? "Anyone with the list's link can see it and how far along its goals are, but it is listed nowhere."
                : 'Only you can see this list.'}
          </Text>
        </Stack>
        {error ? (
          <Alert color={dangerColor} title="Could not save list">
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
  submitLabel = 'Create list',
}: NewListModalProps) {
  const queryClient = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  const create = useMutation({
    mutationFn: async (fields: ListFields) => {
      const list = await createList(uuidv7(), fields)
      await onCreated?.(list)
      return list
    },
    onSuccess: () => {
      setError(null)
      queryClient.invalidateQueries({ queryKey: listQueries.all() })
      onClose()
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  return (
    <Modal opened={opened} onClose={onClose} title="New list">
      <ListForm
        initial={initial}
        submitLabel={submitLabel}
        pending={create.isPending}
        error={error}
        onSubmit={(f) => create.mutate(f)}
      />
    </Modal>
  )
}
