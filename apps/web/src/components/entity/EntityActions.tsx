import { ActionIcon, Button, Group, Menu, Modal, Text, Tooltip } from '@mantine/core'
import { useState, type ReactNode } from 'react'
import { dangerMenuItemProps } from '../../colors'
import { DeleteIcon, EditIcon, MoreIcon } from '../../icons'
import { DeleteConfirmModal } from '../DeleteConfirmModal'
import { useEntityActions, type EntityModel } from './model'

/** What an edit form is given: the save's state and how to send the new fields. */
export interface EntityFormState<F> {
  pending: boolean
  /** The save's failure, to show above the form's button. */
  error: unknown
  submit: (fields: F) => void
}

export interface EntityActionsProps<T extends { id: string }, F> {
  model: EntityModel<T, F>
  entity: T
  /** Icon-only and small, for a row in a list; the default is for a page header. */
  compact?: boolean
  /**
   * The form for editing the record, shown in a modal with the model's
   * `update` behind it. Without it, `onEdit` takes over.
   */
  editForm?: (entity: T, form: EntityFormState<F>) => ReactNode
  /** Edits some other way, e.g. a record that turns into a form in place. */
  onEdit?: () => void
  /**
   * Puts Edit first in the dots menu instead of a button beside it, for a
   * page whose header has actions of its own to show (a list's Share).
   */
  editInMenu?: boolean
  /** False hides the edit action, e.g. for a record someone else owns. */
  canEdit?: (entity: T) => boolean
  /** False hides the delete action. */
  canDelete?: (entity: T) => boolean
  /** Extra items for the dots menu, before Delete: `Menu.Item`s. */
  menuItems?: (entity: T) => ReactNode
  /** What the delete confirmation says will be lost. */
  deleteNote?: (entity: T) => ReactNode
  /** How the confirmation names the record; default "this <noun>". */
  deleteWhat?: string
  /** Runs once the record is deleted, e.g. leaving its page. */
  onDeleted?: () => void
  /** What the dots button names for a screen reader, as in "More actions for 441"; it tells rows of them apart. */
  label?: string
}

/**
 * The actions every record has, in the same places everywhere: Edit beside
 * the record's own actions, and a dots menu holding the less common ones
 * with Delete last, behind the confirmation every delete in the app uses.
 */
export function EntityActions<T extends { id: string }, F>({
  model,
  entity,
  compact,
  editForm,
  onEdit,
  editInMenu,
  canEdit = () => true,
  canDelete = () => true,
  menuItems,
  deleteNote,
  deleteWhat,
  onDeleted,
  label,
}: EntityActionsProps<T, F>) {
  const { save, remove } = useEntityActions(model, entity.id, { entity })
  const [editing, setEditing] = useState(false)
  const [confirming, setConfirming] = useState(false)

  const formEdit = Boolean(editForm && model.update)
  const showEdit = canEdit(entity) && (formEdit || onEdit !== undefined)
  const showDelete = canDelete(entity) && model.remove !== undefined
  const iconSize = compact ? 14 : 16
  const editLabel = `Edit ${model.noun}`

  const closeEditor = () => {
    setEditing(false)
    save.reset()
  }

  return (
    <>
      <Group gap={4} wrap="nowrap">
        {showEdit && !editInMenu ? (
          compact ? (
            <Tooltip label={editLabel}>
              <ActionIcon
                size="sm"
                aria-label={editLabel}
                onClick={onEdit ?? (() => setEditing(true))}
              >
                <EditIcon size={iconSize} />
              </ActionIcon>
            </Tooltip>
          ) : (
            <Button
              size="compact-xs"
              variant="subtle"
              leftSection={<EditIcon size={14} />}
              onClick={onEdit ?? (() => setEditing(true))}
              aria-label={editLabel}
              data-tour={`edit-${model.noun}`}
            >
              Edit
            </Button>
          )
        ) : null}
        {menuItems || showDelete || (showEdit && editInMenu) ? (
          <Menu position="bottom-end" withinPortal>
            <Tooltip label="More actions">
              <Menu.Target>
                <ActionIcon
                  size={compact ? 'sm' : undefined}
                  aria-label={label ? `More actions for ${label}` : 'More actions'}
                >
                  <MoreIcon size={iconSize} />
                </ActionIcon>
              </Menu.Target>
            </Tooltip>
            <Menu.Dropdown>
              {showEdit && editInMenu ? (
                <Menu.Item
                  leftSection={<EditIcon size={14} />}
                  onClick={onEdit ?? (() => setEditing(true))}
                  data-tour={`edit-${model.noun}`}
                >
                  {editLabel}
                </Menu.Item>
              ) : null}
              {menuItems?.(entity)}
              {(showEdit && editInMenu) || menuItems ? showDelete ? <Menu.Divider /> : null : null}
              {showDelete ? (
                <Menu.Item
                  {...dangerMenuItemProps}
                  leftSection={<DeleteIcon size={14} />}
                  onClick={() => setConfirming(true)}
                >
                  Delete {model.noun}
                </Menu.Item>
              ) : null}
            </Menu.Dropdown>
          </Menu>
        ) : null}
      </Group>
      {formEdit && editForm ? (
        <Modal opened={editing} onClose={closeEditor} title={editLabel}>
          {editForm(entity, {
            pending: save.isPending,
            error: save.error,
            submit: (fields) => save.mutate(fields, { onSuccess: closeEditor }),
          })}
        </Modal>
      ) : null}
      {showDelete ? (
        <DeleteConfirmModal
          opened={confirming}
          onClose={() => setConfirming(false)}
          what={deleteWhat ?? `this ${model.noun}`}
          onConfirm={async () => {
            await remove.mutateAsync()
            onDeleted?.()
          }}
        >
          {deleteNote ? <Text size="sm">{deleteNote(entity)}</Text> : null}
        </DeleteConfirmModal>
      ) : null}
    </>
  )
}
