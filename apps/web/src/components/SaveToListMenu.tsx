import { Button, Checkbox, Menu, Tooltip } from '@mantine/core'
import { AddIcon, DoneIcon, PracticeIcon, SaveToListIcon } from '../icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { addSiteswapsToList, addToList, fetchLists, removeFromList } from '../api/lists'
import { addTemplateEntry, fetchTemplates } from '../api/templates'
import { fetchListsContaining, fetchTrickForSiteswap } from '../api/tricks'
import type { TrickList } from '../api/types'
import { uuidv7 } from '../lib/uuid'
import { ListIcon } from './ListIcon'
import { NewListModal } from './ListForm'

interface ListMembershipMenuProps {
  /** Ids of the user's lists that already hold the item. */
  containing: Set<string>
  onToggle: (listId: string, add: boolean) => void
  /** Puts the item on a list just created for it. */
  onCreate: (list: TrickList) => Promise<void>
  /**
   * Adds the item to one of the user's practice routines, when it can be
   * (a routine holds tricks, so a bare pattern has none to add). Omitted
   * leaves the routines out of the menu.
   */
  onAddToRoutine?: (templateId: string) => Promise<unknown>
}

/**
 * The user's routines in the save menu: a routine is a plan they keep, so
 * the trick they are looking at is as likely to belong there as on a
 * list. One way, like "Up next": a routine's entries are reordered and
 * given bars on its own page, not unticked here.
 */
function RoutineMenuItems({ onAdd }: { onAdd: (templateId: string) => Promise<unknown> }) {
  const templatesQuery = useQuery({ queryKey: ['practice-templates'], queryFn: fetchTemplates })
  const [added, setAdded] = useState<string[]>([])
  const add = useMutation({
    mutationFn: onAdd,
    onSuccess: (_, templateId) => setAdded((ids) => [...ids, templateId]),
  })
  const templates = templatesQuery.data ?? []
  if (templates.length === 0) return null

  return (
    <>
      <Menu.Divider />
      <Menu.Label>Add to a routine</Menu.Label>
      {templates.map((template) => (
        <Menu.Item
          key={template.id}
          leftSection={<ListIcon name={template.icon} size={14} />}
          rightSection={
            added.includes(template.id) ? <DoneIcon size={14} /> : <PracticeIcon size={14} />
          }
          disabled={added.includes(template.id) || add.isPending}
          onClick={() => add.mutate(template.id)}
        >
          {template.name}
        </Menu.Item>
      ))}
    </>
  )
}

/** A menu of the user's own lists, each a checkbox toggling membership, plus "New list". */
function ListMembershipMenu({
  containing,
  onToggle,
  onCreate,
  onAddToRoutine,
}: ListMembershipMenuProps) {
  const listsQuery = useQuery({ queryKey: ['lists'], queryFn: fetchLists })
  const own = (listsQuery.data ?? []).filter((l) => l.owned)
  const [creating, setCreating] = useState(false)
  const [menuOpened, setMenuOpened] = useState(false)

  return (
    <>
      <Menu
        shadow="md"
        position="bottom-end"
        closeOnItemClick={false}
        opened={menuOpened}
        onChange={setMenuOpened}
      >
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
              rightSection={
                <Checkbox size="xs" checked={containing.has(list.id)} readOnly tabIndex={-1} />
              }
              onClick={() => onToggle(list.id, !containing.has(list.id))}
            >
              {list.name}
            </Menu.Item>
          ))}
          {own.length > 0 ? <Menu.Divider /> : null}
          <Menu.Item
            leftSection={<AddIcon size={14} />}
            closeMenuOnClick
            onClick={() => setCreating(true)}
          >
            New list...
          </Menu.Item>
          {onAddToRoutine ? <RoutineMenuItems onAdd={onAddToRoutine} /> : null}
        </Menu.Dropdown>
      </Menu>
      <NewListModal
        opened={creating}
        onClose={() => setCreating(false)}
        onCreated={onCreate}
        submitLabel="Create and save"
      />
    </>
  )
}

/** Toggles a trick's membership in the user's lists. */
export function SaveToListMenu({ trickId }: { trickId: string }) {
  const queryClient = useQueryClient()
  const containingQuery = useQuery({
    queryKey: ['trick-lists', trickId],
    queryFn: () => fetchListsContaining(trickId),
  })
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
      onCreate={async (list) => {
        await addToList(list.id, trickId)
        invalidate(list.id)
      }}
      onAddToRoutine={async (templateId) => {
        const entry = await addTemplateEntry(templateId, { id: uuidv7(), kind: 'trick', trickId })
        queryClient.invalidateQueries({ queryKey: ['template-entries', templateId] })
        return entry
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
      onCreate={async (list) => {
        await addSiteswapsToList(list.id, [notation])
        invalidate(list.id)
      }}
    />
  )
}
