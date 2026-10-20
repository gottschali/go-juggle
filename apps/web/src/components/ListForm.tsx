import {
  Alert,
  Button,
  Group,
  Modal,
  SegmentedControl,
  Select,
  Stack,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { errorMessage } from '../api/auth'
import { createList, listQueries, type ListFields } from '../api/lists'
import type { TrickList } from '../api/types'
import { listIcons } from '../icons'
import { isSingleGrapheme } from '../lib/text'
import { uuidv7 } from '../lib/uuid'
import { ListIcon } from './ListIcon'
import { dangerColor } from '../colors'

const digits = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine']

/** "NumberCircleSeven" reads as "Number 7", anything else is split into words. */
const iconLabel = (name: string) => {
  const digit = digits.indexOf(name.replace(/^NumberCircle/, ''))
  if (name.startsWith('NumberCircle') && digit >= 0) return `Number ${digit}`
  return name.replace(/([a-z])([A-Z])/g, '$1 $2')
}

const iconOptions = Object.keys(listIcons).map((name) => ({ value: name, label: iconLabel(name) }))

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
  const [name, setName] = useState(initial?.name ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [icon, setIcon] = useState<string | null>(
    initialEmoji ? 'ListBullets' : initialIcon || 'ListBullets',
  )
  const [emoji, setEmoji] = useState(initialEmoji)
  const [visibility, setVisibility] = useState<ListFields['visibility']>(
    initial?.visibility ?? 'private',
  )
  const emojiProblem =
    emoji.trim() !== '' && !isSingleGrapheme(emoji.trim()) ? 'One emoji or character' : null

  return (
    <Stack gap="xs">
      <TextInput
        label="Name"
        value={name}
        onChange={(e) => setName(e.currentTarget.value)}
        data-autofocus
        required
      />
      <Textarea
        label="Description"
        autosize
        minRows={2}
        value={description}
        onChange={(e) => setDescription(e.currentTarget.value)}
      />
      <Group gap="xs" align="flex-start" wrap="nowrap">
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
          disabled={emoji.trim() !== ''}
          flex={1}
        />
        <TextInput
          label="Or an emoji"
          placeholder="🎯"
          value={emoji}
          onChange={(e) => setEmoji(e.currentTarget.value)}
          error={emojiProblem}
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
          value={visibility}
          onChange={(v) => setVisibility(v as ListFields['visibility'])}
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
        <Button
          onClick={() =>
            onSubmit({
              name: name.trim(),
              description: description.trim(),
              icon: emoji.trim() || icon || '',
              visibility,
            })
          }
          loading={pending}
          disabled={!name.trim() || emojiProblem !== null}
        >
          {submitLabel}
        </Button>
      </Group>
    </Stack>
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
