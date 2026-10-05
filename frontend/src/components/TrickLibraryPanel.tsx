import { ActionIcon, Alert, Anchor, Badge, Button, Group, Loader, Stack, Table, Text, TextInput, Title, Tooltip } from '@mantine/core'
import { EyeIcon } from '@phosphor-icons/react/dist/icons/Eye'
import { GearSixIcon } from '@phosphor-icons/react/dist/icons/GearSix'
import { TrashIcon } from '@phosphor-icons/react/dist/icons/Trash'
import { XIcon } from '@phosphor-icons/react/dist/icons/X'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { assignTag, createTag, fetchTags, fetchTagsForTrick, removeTag } from '../api/tags'
import { errorMessage } from '../api/auth'
import { createTrick, deleteTrick, fetchTricks, trickLabel } from '../api/tricks'
import type { Tag, Trick } from '../api/types'
import { useTrickAutofill } from '../hooks/useTrickAutofill'
import { tagColor } from '../lib/tagColor'
import { uuidv7 } from '../lib/uuid'
import { CreatableSelect } from './CreatableSelect'
import { ManageTagsModal } from './ManageTagsModal'
import { RequireSession } from './RequireSession'
import { TrickDetail } from './TrickDetail'

function TrickTags({ trick }: { trick: Trick }) {
  const queryClient = useQueryClient()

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
    onSuccess: invalidate,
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
            color={tagColor(tag.id)}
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
      <CreatableSelect
        placeholder="Add tag"
        size="xs"
        data={available.map((t: Tag) => ({ value: t.id, label: t.name }))}
        value={null}
        onSelect={(tagId) => assignMutation.mutate(tagId)}
        onCreate={(name) => createAndAssignMutation.mutate(name)}
        creating={createAndAssignMutation.isPending}
      />
    </Stack>
  )
}

function TrickRow({ trick }: { trick: Trick }) {
  const queryClient = useQueryClient()
  const deleteMutation = useMutation({
    mutationFn: () => deleteTrick(trick.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['tricks'] }),
  })

  return (
    <Table.Tr>
      <Table.Td>
        <Anchor component={Link} to={`?trick=${trick.id}`} fw={500}>
          {trickLabel(trick)}
        </Anchor>
      </Table.Td>
      <Table.Td>
        {trick.siteswap && trick.name ? (
          <Badge variant="outline" style={{ textTransform: 'none' }}>
            {trick.siteswap}
          </Badge>
        ) : null}
      </Table.Td>
      <Table.Td>
        <TrickTags trick={trick} />
      </Table.Td>
      <Table.Td>
        <Group gap={4} wrap="nowrap">
          <Tooltip label="View details">
            <ActionIcon
              component={Link}
              to={`?trick=${trick.id}`}
              variant="subtle"
              aria-label={`View ${trickLabel(trick)}`}
            >
              <EyeIcon size={16} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label="Delete trick">
            <ActionIcon
              color="red"
              variant="subtle"
              aria-label={`Delete ${trickLabel(trick)}`}
              onClick={() => deleteMutation.mutate()}
              loading={deleteMutation.isPending}
            >
              <TrashIcon size={16} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </Table.Td>
    </Table.Tr>
  )
}

function TrickLibrary() {
  const queryClient = useQueryClient()
  const [newTrickName, setNewTrickName] = useState('')
  const [newSiteswap, setNewSiteswap] = useState('')
  const [createError, setCreateError] = useState<string | null>(null)
  const [manageTagsOpened, setManageTagsOpened] = useState(false)
  useTrickAutofill({ name: newTrickName, siteswap: newSiteswap, setName: setNewTrickName })

  const tricksQuery = useQuery({ queryKey: ['tricks'], queryFn: fetchTricks })

  const createMutation = useMutation({
    mutationFn: () =>
      createTrick(uuidv7(), { name: newTrickName.trim() || undefined, siteswap: newSiteswap.trim() || undefined }),
    onSuccess: () => {
      setNewTrickName('')
      setNewSiteswap('')
      setCreateError(null)
      queryClient.invalidateQueries({ queryKey: ['tricks'] })
    },
    onError: async (err) => setCreateError(await errorMessage(err)),
  })

  return (
    <Stack gap="sm">
      <Group justify="space-between">
        <Title order={4}>Your tricks</Title>
        <Button size="xs" variant="subtle" leftSection={<GearSixIcon size={14} />} onClick={() => setManageTagsOpened(true)}>
          Manage tags
        </Button>
      </Group>

      <ManageTagsModal opened={manageTagsOpened} onClose={() => setManageTagsOpened(false)} />

      <Group gap="xs" wrap="nowrap">
        <TextInput
          placeholder="Trick name (e.g. 3 ball cascade)"
          value={newTrickName}
          onChange={(e) => setNewTrickName(e.currentTarget.value)}
          flex={2}
        />
        <TextInput
          placeholder="Siteswap (optional)"
          value={newSiteswap}
          onChange={(e) => setNewSiteswap(e.currentTarget.value)}
          flex={1}
        />
        <Button
          onClick={() => createMutation.mutate()}
          disabled={!newTrickName.trim() && !newSiteswap.trim()}
          loading={createMutation.isPending}
        >
          Add trick
        </Button>
      </Group>
      {createError ? (
        <Alert color="red" title="Could not add trick">
          {createError}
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
              <Table.Th>Siteswap</Table.Th>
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
          No tricks yet. Add one above, or copy one from a list in Trick Lists.
        </Text>
      ) : null}
    </Stack>
  )
}

function TrickLibraryOrDetail() {
  const [searchParams, setSearchParams] = useSearchParams()
  const trickId = searchParams.get('trick')
  if (trickId) {
    return <TrickDetail key={trickId} trickId={trickId} onBack={() => setSearchParams({})} />
  }
  return <TrickLibrary />
}

/**
 * The trick library UI: create/delete tricks and assign tags, plus a
 * per-trick page (metadata, links, related tricks, notes, lists, and
 * practice) reached via ?trick=<id>. Gated on a session: shows the login
 * form until one exists.
 */
export function TrickLibraryPanel() {
  return (
    <RequireSession>
      <TrickLibraryOrDetail />
    </RequireSession>
  )
}
