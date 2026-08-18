import { ActionIcon, Badge, Button, Group, Modal, Stack, Text, TextInput } from '@mantine/core'
import { CheckIcon } from '@phosphor-icons/react/dist/icons/Check'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/icons/PencilSimple'
import { TrashIcon } from '@phosphor-icons/react/dist/icons/Trash'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { deleteTag, fetchTags, renameTag } from '../api/tags'
import type { Tag } from '../api/types'
import { tagColor } from '../lib/tagColor'

function TagManageRow({ tag }: { tag: Tag }) {
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(tag.name)
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['tags'] })
    queryClient.invalidateQueries({ queryKey: ['trick-tags'] })
  }

  const renameMutation = useMutation({
    mutationFn: (newName: string) => renameTag(tag.id, newName),
    onSuccess: () => {
      setEditing(false)
      invalidate()
    },
  })
  const deleteMutation = useMutation({
    mutationFn: () => deleteTag(tag.id),
    onSuccess: invalidate,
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
        <Badge variant="light" color={tagColor(tag.id)}>
          {tag.name}
        </Badge>
      )}
      {editing || tag.isFixed ? null : (
        <Group gap={4} wrap="nowrap">
          <ActionIcon size="sm" variant="subtle" aria-label={`Rename ${tag.name}`} onClick={() => setEditing(true)}>
            <PencilSimpleIcon size={14} />
          </ActionIcon>
          {confirmingDelete ? (
            <Group gap={4} wrap="nowrap">
              <Text size="xs" c="red">
                Delete?
              </Text>
              <ActionIcon
                size="sm"
                color="red"
                variant="filled"
                aria-label={`Confirm delete ${tag.name}`}
                onClick={() => deleteMutation.mutate()}
                loading={deleteMutation.isPending}
              >
                <CheckIcon size={14} />
              </ActionIcon>
              <Button size="xs" variant="subtle" onClick={() => setConfirmingDelete(false)}>
                Cancel
              </Button>
            </Group>
          ) : (
            <ActionIcon
              size="sm"
              color="red"
              variant="subtle"
              aria-label={`Delete ${tag.name}`}
              onClick={() => setConfirmingDelete(true)}
            >
              <TrashIcon size={14} />
            </ActionIcon>
          )}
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

export function ManageTagsModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const tagsQuery = useQuery({ queryKey: ['tags'], queryFn: fetchTags })

  return (
    <Modal opened={opened} onClose={onClose} title="Manage tags">
      <Stack gap="xs">
        {(tagsQuery.data ?? []).length === 0 ? (
          <Text size="sm" c="dimmed">
            No tags yet -- add one from a trick's tag field.
          </Text>
        ) : (
          (tagsQuery.data ?? []).map((tag) => <TagManageRow key={tag.id} tag={tag} />)
        )}
      </Stack>
    </Modal>
  )
}
