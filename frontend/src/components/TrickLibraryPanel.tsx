import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Group,
  Loader,
  Select,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core'
import { PlusIcon } from '@phosphor-icons/react/dist/icons/Plus'
import { TrashIcon } from '@phosphor-icons/react/dist/icons/Trash'
import { XIcon } from '@phosphor-icons/react/dist/icons/X'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { fetchCurrentUser, logout } from '../api/auth'
import { assignTag, createTag, fetchTags, fetchTagsForTrick, removeTag } from '../api/tags'
import { createTrick, deleteTrick, fetchTricks, renameTrick } from '../api/tricks'
import type { Tag, Trick } from '../api/types'
import { uuidv7 } from '../lib/uuid'
import { DevLoginForm } from './DevLoginForm'

function TrickTags({ trick }: { trick: Trick }) {
  const queryClient = useQueryClient()
  const [newTagName, setNewTagName] = useState('')

  const assignedQuery = useQuery({
    queryKey: ['trick-tags', trick.id],
    queryFn: () => fetchTagsForTrick(trick.id),
  })
  const allTagsQuery = useQuery({ queryKey: ['tags'], queryFn: fetchTags })

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['trick-tags', trick.id] })
    queryClient.invalidateQueries({ queryKey: ['tags'] })
  }

  const assignMutation = useMutation({
    mutationFn: (tagId: string) => assignTag(trick.id, tagId),
    onSuccess: invalidate,
  })
  const removeMutation = useMutation({
    mutationFn: (tagId: string) => removeTag(trick.id, tagId),
    onSuccess: invalidate,
  })
  const createAndAssignMutation = useMutation({
    mutationFn: async (name: string) => {
      const tag = await createTag(uuidv7(), name)
      await assignTag(trick.id, tag.id)
    },
    onSuccess: () => {
      setNewTagName('')
      invalidate()
    },
  })

  const assigned = assignedQuery.data ?? []
  const assignedIds = new Set(assigned.map((t) => t.id))
  const available = (allTagsQuery.data ?? []).filter((t: Tag) => !assignedIds.has(t.id))

  return (
    <Stack gap={4}>
      <Group gap={4} wrap="wrap">
        {assigned.map((tag) => (
          <Badge
            key={tag.id}
            variant="light"
            rightSection={
              <ActionIcon
                size="xs"
                variant="transparent"
                color="gray"
                aria-label={`Remove ${tag.name}`}
                onClick={() => removeMutation.mutate(tag.id)}
              >
                <XIcon size={10} />
              </ActionIcon>
            }
          >
            {tag.name}
          </Badge>
        ))}
      </Group>
      <Group gap={4} wrap="nowrap">
        <Select
          placeholder="Add existing tag"
          size="xs"
          data={available.map((t: Tag) => ({ value: t.id, label: t.name }))}
          value={null}
          onChange={(tagId) => tagId && assignMutation.mutate(tagId)}
          disabled={available.length === 0}
          searchable
          clearable={false}
          w={160}
        />
        <TextInput
          placeholder="New tag name"
          size="xs"
          value={newTagName}
          onChange={(e) => setNewTagName(e.currentTarget.value)}
          w={140}
        />
        <ActionIcon
          size="input-xs"
          variant="light"
          aria-label="Create and assign tag"
          disabled={!newTagName.trim()}
          onClick={() => createAndAssignMutation.mutate(newTagName.trim())}
        >
          <PlusIcon size={14} />
        </ActionIcon>
      </Group>
    </Stack>
  )
}

function TrickRow({ trick }: { trick: Trick }) {
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(trick.name ?? '')

  const invalidateTricks = () => queryClient.invalidateQueries({ queryKey: ['tricks'] })

  const renameMutation = useMutation({
    mutationFn: (newName: string) => renameTrick(trick.id, newName),
    onSuccess: () => {
      setEditing(false)
      invalidateTricks()
    },
  })
  const deleteMutation = useMutation({
    mutationFn: () => deleteTrick(trick.id),
    onSuccess: invalidateTricks,
  })

  return (
    <Table.Tr>
      <Table.Td>
        {editing ? (
          <Group gap={4} wrap="nowrap">
            <TextInput
              size="xs"
              value={name}
              onChange={(e) => setName(e.currentTarget.value)}
              autoFocus
            />
            <Button
              size="xs"
              onClick={() => renameMutation.mutate(name)}
              loading={renameMutation.isPending}
              disabled={!name.trim()}
            >
              Save
            </Button>
            <Button size="xs" variant="subtle" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </Group>
        ) : (
          <Text
            fw={500}
            style={{ cursor: 'pointer' }}
            onClick={() => setEditing(true)}
            title="Click to rename"
          >
            {trick.name ?? <Text component="span" c="dimmed" fs="italic">(unnamed)</Text>}
          </Text>
        )}
      </Table.Td>
      <Table.Td>
        <TrickTags trick={trick} />
      </Table.Td>
      <Table.Td>
        <ActionIcon
          color="red"
          variant="subtle"
          aria-label={`Delete ${trick.name ?? trick.id}`}
          onClick={() => deleteMutation.mutate()}
          loading={deleteMutation.isPending}
        >
          <TrashIcon size={16} />
        </ActionIcon>
      </Table.Td>
    </Table.Tr>
  )
}

function TrickLibrary() {
  const queryClient = useQueryClient()
  const [newTrickName, setNewTrickName] = useState('')

  const tricksQuery = useQuery({ queryKey: ['tricks'], queryFn: fetchTricks })

  const createMutation = useMutation({
    mutationFn: (name: string) => createTrick(uuidv7(), name),
    onSuccess: () => {
      setNewTrickName('')
      queryClient.invalidateQueries({ queryKey: ['tricks'] })
    },
  })
  const logoutMutation = useMutation({
    mutationFn: logout,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['me'] }),
  })

  return (
    <Stack gap="sm">
      <Group justify="space-between">
        <Title order={4}>Your tricks</Title>
        <Button size="xs" variant="subtle" onClick={() => logoutMutation.mutate()}>
          Log out
        </Button>
      </Group>

      <Group gap="xs" wrap="nowrap">
        <TextInput
          placeholder="Trick name (e.g. 3 ball cascade)"
          value={newTrickName}
          onChange={(e) => setNewTrickName(e.currentTarget.value)}
          flex={1}
        />
        <Button
          onClick={() => createMutation.mutate(newTrickName.trim())}
          disabled={!newTrickName.trim()}
          loading={createMutation.isPending}
        >
          Add trick
        </Button>
      </Group>
      {createMutation.isError ? (
        <Alert color="red" title="Could not add trick">
          {(createMutation.error as Error).message}
        </Alert>
      ) : null}

      {tricksQuery.isLoading ? (
        <Group gap="xs">
          <Loader size="sm" />
          <Text size="sm">Loading tricks...</Text>
        </Group>
      ) : null}
      {tricksQuery.error instanceof Error ? (
        <Alert color="red" title="Unable to load tricks">
          {tricksQuery.error.message}
        </Alert>
      ) : null}

      {tricksQuery.data && tricksQuery.data.length > 0 ? (
        <Table verticalSpacing="xs">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Name</Table.Th>
              <Table.Th>Tags</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {tricksQuery.data.map((trick) => (
              <TrickRow key={trick.id} trick={trick} />
            ))}
          </Table.Tbody>
        </Table>
      ) : tricksQuery.data ? (
        <Text size="sm" c="dimmed">
          No tricks yet, add one above.
        </Text>
      ) : null}
    </Stack>
  )
}

/**
 * The start of the real trick library UI: create/rename/delete tricks and
 * assign tags, backed by the DB-backed API (#75/#85). Gated on a session:
 * shows the dev login form until one exists.
 */
export function TrickLibraryPanel() {
  const meQuery = useQuery({ queryKey: ['me'], queryFn: fetchCurrentUser })

  if (meQuery.isLoading) {
    return (
      <Group gap="xs">
        <Loader size="sm" />
        <Text size="sm">Checking session...</Text>
      </Group>
    )
  }

  if (!meQuery.data) {
    return <DevLoginForm />
  }

  return <TrickLibrary />
}
