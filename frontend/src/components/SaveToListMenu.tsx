import { Button, Checkbox, Group, Menu, Modal, Stack, Text, TextInput, Tooltip } from '@mantine/core'
import { AddIcon, SaveToListIcon } from '../icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { errorMessage } from '../api/auth'
import { addSiteswapsToList, addToList, createList, fetchLists, removeFromList } from '../api/lists'
import { fetchListsContaining, fetchTrickForSiteswap } from '../api/tricks'
import { uuidv7 } from '../lib/uuid'
import { ListIcon } from './ListIcon'

interface ListMembershipMenuProps {
  /** Ids of the user's lists that already hold the item. */
  containing: Set<string>
  onToggle: (listId: string, add: boolean) => void
  /** Creates a list with the item on it. */
  onCreate: (name: string) => Promise<void>
}

/** A menu of the user's own lists, each a checkbox toggling membership, plus "New list". */
function ListMembershipMenu({ containing, onToggle, onCreate }: ListMembershipMenuProps) {
  const listsQuery = useQuery({ queryKey: ['lists'], queryFn: fetchLists })
  const own = (listsQuery.data ?? []).filter((l) => l.owned)
  const [creating, setCreating] = useState(false)
  const [menuOpened, setMenuOpened] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const create = useMutation({
    mutationFn: () => onCreate(name.trim()),
    onSuccess: () => {
      setCreating(false)
      setName('')
      setError(null)
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  return (
    <>
      <Menu shadow="md" position="bottom-end" closeOnItemClick={false} opened={menuOpened} onChange={setMenuOpened}>
        <Tooltip
          label="Collect it in your lists, to keep a set of tricks to learn, a routine, or one to share. Tick a list to add it, untick to take it off."
          multiline
          w={280}
          openDelay={400}
          position="left"
          disabled={menuOpened}
        >
          <Menu.Target>
            <Button size="xs" variant="light" leftSection={<SaveToListIcon size={14} />}>
              Save to list{containing.size > 0 ? ` (${containing.size})` : ''}
            </Button>
          </Menu.Target>
        </Tooltip>
        <Menu.Dropdown>
          {own.map((list) => (
            <Menu.Item
              key={list.id}
              leftSection={<ListIcon name={list.icon} size={14} />}
              rightSection={<Checkbox size="xs" checked={containing.has(list.id)} readOnly tabIndex={-1} />}
              onClick={() => onToggle(list.id, !containing.has(list.id))}
            >
              {list.name}
            </Menu.Item>
          ))}
          {own.length > 0 ? <Menu.Divider /> : null}
          <Menu.Item leftSection={<AddIcon size={14} />} closeMenuOnClick onClick={() => setCreating(true)}>
            New list...
          </Menu.Item>
        </Menu.Dropdown>
      </Menu>
      <Modal opened={creating} onClose={() => setCreating(false)} title="New list">
        <Stack gap="xs">
          <TextInput label="Name" value={name} onChange={(e) => setName(e.currentTarget.value)} data-autofocus />
          {error ? (
            <Text size="xs" c="red">
              {error}
            </Text>
          ) : null}
          <Group justify="flex-end">
            <Button onClick={() => create.mutate()} loading={create.isPending} disabled={!name.trim()}>
              Create and save
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  )
}

const newPrivateList = (name: string) =>
  createList(uuidv7(), { name, icon: 'ListBullets', visibility: 'private' })

/** Toggles a trick's membership in the user's lists. */
export function SaveToListMenu({ trickId }: { trickId: string }) {
  const queryClient = useQueryClient()
  const containingQuery = useQuery({ queryKey: ['trick-lists', trickId], queryFn: () => fetchListsContaining(trickId) })
  const invalidate = (listId: string) => {
    queryClient.invalidateQueries({ queryKey: ['trick-lists', trickId] })
    queryClient.invalidateQueries({ queryKey: ['lists'] })
    queryClient.invalidateQueries({ queryKey: ['list-entries', listId] })
  }
  const toggle = useMutation({
    mutationFn: ({ listId, add }: { listId: string; add: boolean }) =>
      add ? addToList(listId, trickId) : removeFromList(listId, trickId),
    onSuccess: (_, { listId }) => invalidate(listId),
  })

  return (
    <ListMembershipMenu
      containing={new Set(containingQuery.data ?? [])}
      onToggle={(listId, add) => toggle.mutate({ listId, add })}
      onCreate={async (name) => {
        const list = await newPrivateList(name)
        await addToList(list.id, trickId)
        invalidate(list.id)
      }}
    />
  )
}

/**
 * Toggles a bare pattern's membership in the user's lists. Adding saves it
 * as the user's trick for that pattern (reusing one they already have), so
 * looking at a pattern never creates a trick on its own.
 */
export function SaveSiteswapToListMenu({ notation }: { notation: string }) {
  const queryClient = useQueryClient()
  const trickQuery = useQuery({
    queryKey: ['trick-for-siteswap', notation],
    queryFn: () => fetchTrickForSiteswap(notation),
  })
  const trickId = trickQuery.data?.id
  const containingQuery = useQuery({
    queryKey: ['trick-lists', trickId],
    queryFn: () => fetchListsContaining(trickId!),
    enabled: Boolean(trickId),
  })
  const invalidate = (listId: string) => {
    queryClient.invalidateQueries({ queryKey: ['trick-for-siteswap', notation] })
    queryClient.invalidateQueries({ queryKey: ['trick-lists'] })
    queryClient.invalidateQueries({ queryKey: ['lists'] })
    queryClient.invalidateQueries({ queryKey: ['list-entries', listId] })
    queryClient.invalidateQueries({ queryKey: ['tricks'] })
  }
  const toggle = useMutation({
    mutationFn: async ({ listId, add }: { listId: string; add: boolean }) => {
      if (add) await addSiteswapsToList(listId, [notation])
      else if (trickId) await removeFromList(listId, trickId)
    },
    onSuccess: (_, { listId }) => invalidate(listId),
  })

  return (
    <ListMembershipMenu
      containing={new Set(trickId ? (containingQuery.data ?? []) : [])}
      onToggle={(listId, add) => toggle.mutate({ listId, add })}
      onCreate={async (name) => {
        const list = await newPrivateList(name)
        await addSiteswapsToList(list.id, [notation])
        invalidate(list.id)
      }}
    />
  )
}
