import { ActionIcon, Badge, Button, Group, Modal, Stack, Text, TextInput } from '@mantine/core'
import { AddIcon, DeleteIcon, EditIcon } from '../icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { errorMessage } from '../api/auth'
import { createTag, deleteTag, fetchTags, renameTag } from '../api/tags'
import type { Tag } from '../api/types'
import { tagColor } from '../lib/tagColor'
import { uuidv7 } from '../lib/uuid'
import { DeleteConfirmModal } from './DeleteConfirmModal'
import { TagSideIcon } from './TagSideIcon'
import { dangerColor } from '../colors'

function TagManageRow({ tag }: { tag: Tag }) {
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(tag.name)
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['tags'] })
    queryClient.invalidateQueries({ queryKey: ['trick-tags'] })
    queryClient.invalidateQueries({ queryKey: ['tag-assignments'] })
  }

  const renameMutation = useMutation({
    mutationFn: (newName: string) => renameTag(tag.id, newName),
    onSuccess: () => {
      setEditing(false)
      invalidate()
    },
  })

  return (
    <Group gap="xs" wrap="nowrap" justify="space-between">
      {editing ? (
        <Group gap={4} wrap="nowrap" flex={1}>
          <TextInput size="xs" value={name} onChange={(e) => setName(e.currentTarget.value)} autoFocus flex={1} />
          <Button size="xs" onClick={() => renameMutation.mutate(name)} loading={renameMutation.isPending} disabled={!name.trim()}>
            Save
          </Button>
          <Button size="xs" variant="subtle" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        </Group>
      ) : (
        <Badge variant="light" color={tagColor(tag.id)} leftSection={<TagSideIcon tag={tag} />}>
          {tag.name}
        </Badge>
      )}
      {editing || tag.isFixed ? null : (
        <Group gap={4} wrap="nowrap">
          <ActionIcon size="sm" variant="subtle" aria-label={`Rename ${tag.name}`} onClick={() => setEditing(true)}>
            <EditIcon size={14} />
          </ActionIcon>
          <ActionIcon
            size="sm"
            color={dangerColor}
            variant="subtle"
            aria-label={`Delete ${tag.name}`}
            onClick={() => setConfirmingDelete(true)}
          >
            <DeleteIcon size={14} />
          </ActionIcon>
          <DeleteConfirmModal
            opened={confirmingDelete}
            onClose={() => setConfirmingDelete(false)}
            what={`the tag "${tag.name}"`}
            onConfirm={async () => {
              await deleteTag(tag.id)
              invalidate()
            }}
          >
            <Text size="sm">It comes off every trick it's on; the tricks themselves stay.</Text>
          </DeleteConfirmModal>
        </Group>
      )}
      {tag.isFixed && !editing ? (
        <Text size="xs" c="dimmed">
          system tag
        </Text>
      ) : null}
    </Group>
  )
}

/** Creates a tag, to assign to tricks afterwards. */
function AddTagForm({ existing }: { existing: Tag[] }) {
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const trimmed = name.trim()
  const taken = existing.some((t) => t.name.toLowerCase() === trimmed.toLowerCase())

  const create = useMutation({
    mutationFn: () => createTag(uuidv7(), trimmed),
    onSuccess: () => {
      setName('')
      setError(null)
      queryClient.invalidateQueries({ queryKey: ['tags'] })
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (trimmed && !taken) create.mutate()
      }}
    >
      <Group gap="xs" wrap="nowrap" align="flex-start">
        <TextInput
          size="xs"
          placeholder="New tag"
          aria-label="New tag name"
          value={name}
          onChange={(e) => setName(e.currentTarget.value)}
          error={taken ? 'There is already a tag with this name' : error}
          flex={1}
        />
        <Button size="xs" type="submit" leftSection={<AddIcon size={14} />} loading={create.isPending} disabled={!trimmed || taken}>
          Add tag
        </Button>
      </Group>
    </form>
  )
}

export function ManageTagsModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const tagsQuery = useQuery({ queryKey: ['tags'], queryFn: fetchTags })
  const tags = tagsQuery.data ?? []

  return (
    <Modal opened={opened} onClose={onClose} title="Manage tags">
      <Stack gap="xs">
        <AddTagForm existing={tags} />
        {tags.length === 0 ? (
          <Text size="sm" c="dimmed">
            No tags yet.
          </Text>
        ) : (
          tags.map((tag) => <TagManageRow key={tag.id} tag={tag} />)
        )}
      </Stack>
    </Modal>
  )
}
