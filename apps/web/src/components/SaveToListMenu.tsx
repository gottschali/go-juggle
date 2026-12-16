import { Button, Checkbox, Menu, Tooltip } from '@mantine/core'
import { AddIcon, DoneIcon, DropdownIcon, PracticeIcon } from '../icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { addToList, listQueries, removeFromList } from '../api/lists'
import { addTemplateEntry, templateQueries } from '../api/templates'
import { trickQueries } from '../api/tricks'
import type { TrickList } from '../api/types'
import { uuidv7 } from '../lib/uuid'
import { ListIcon } from './ListIcon'
import { NewListModal } from './ListForm'
import { useTranslation } from 'react-i18next'
import { entityName } from '../lib/entityName'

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
  const { t } = useTranslation()
  const templatesQuery = useQuery(templateQueries.list())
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
      <Menu.Label>{t('list.addToARoutine', 'Add to a routine')}</Menu.Label>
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
  const { t } = useTranslation()
  const listsQuery = useQuery(listQueries.list())
  const own = (listsQuery.data ?? []).filter((l) => l.owned)
  const [creating, setCreating] = useState(false)
  const [menuOpened, setMenuOpened] = useState(false)

  return (
    <>
      <Menu
        position="bottom-end"
        closeOnItemClick={false}
        opened={menuOpened}
        onChange={setMenuOpened}
      >
        <Tooltip
          label={t('list.addToAListOrRoutine', 'Add to a list or routine')}
          disabled={menuOpened}
        >
          <Menu.Target>
            <Button
              size="xs"
              variant="default"
              leftSection={<DoneIcon size={14} />}
              rightSection={<DropdownIcon size={12} />}
            >
              {t('shared.saved2', 'Saved')}
              {containing.size > 0 ? ` (${containing.size})` : ''}
            </Button>
          </Menu.Target>
        </Tooltip>
        <Menu.Dropdown>
          <Menu.Label>{t('list.addToAList', 'Add to a list')}</Menu.Label>
          {own.map((list) => (
            <Menu.Item
              key={list.id}
              leftSection={<ListIcon name={list.icon} size={14} />}
              rightSection={<Checkbox.Indicator size="xs" checked={containing.has(list.id)} />}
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
            {t('shared.newEntityEllipsis', 'New {{entity}}…', { entity: entityName('list', 1) })}
          </Menu.Item>
          {onAddToRoutine ? <RoutineMenuItems onAdd={onAddToRoutine} /> : null}
        </Menu.Dropdown>
      </Menu>
      <NewListModal
        opened={creating}
        onClose={() => setCreating(false)}
        onCreated={onCreate}
        submitLabel={t('list.createAndSave', 'Create and save')}
      />
    </>
  )
}

/** Toggles a trick's membership in the user's lists. */
export function SaveToListMenu({ trickId }: { trickId: string }) {
  const queryClient = useQueryClient()
  const containingQuery = useQuery(trickQueries.lists(trickId))
  // The lists subtree covers the list itself and its items.
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: trickQueries.lists(trickId).queryKey })
    queryClient.invalidateQueries({ queryKey: listQueries.all() })
  }
  const toggle = useMutation({
    mutationFn: ({ listId, add }: { listId: string; add: boolean }) =>
      add ? addToList(listId, trickId) : removeFromList(listId, trickId),
    onSuccess: () => invalidate(),
  })

  return (
    <ListMembershipMenu
      containing={new Set(containingQuery.data ?? [])}
      onToggle={(listId, add) => toggle.mutate({ listId, add })}
      onCreate={async (list) => {
        await addToList(list.id, trickId)
        invalidate()
      }}
      onAddToRoutine={async (templateId) => {
        const entry = await addTemplateEntry(templateId, { id: uuidv7(), kind: 'trick', trickId })
        queryClient.invalidateQueries({ queryKey: templateQueries.entries(templateId).queryKey })
        return entry
      }}
    />
  )
}
