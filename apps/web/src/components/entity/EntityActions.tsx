import { ActionIcon, Button, Group, Menu, Modal, Text, Tooltip } from '@mantine/core'
import { useState, type ReactNode } from 'react'
import { dangerMenuItemProps } from '../../colors'
import { DeleteIcon, EditIcon } from '../../icons'
import { DeleteConfirmModal } from '../DeleteConfirmModal'
import { MoreActionsMenu } from '../MoreActionsMenu'
import { useEntityActions, type EntityModel } from './model'
import { useTranslation } from 'react-i18next'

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
  /**
   * A reason Delete cannot run right now, e.g. "delete its logs first": the item
   * stays in the menu, greyed out, with the reason as its tooltip. Null lets it run.
   */
  deleteBlockedReason?: (entity: T) => string | null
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
  deleteBlockedReason,
  menuItems,
  deleteNote,
  deleteWhat,
  onDeleted,
  label,
}: EntityActionsProps<T, F>) {
  const { t } = useTranslation()
  const { save, remove } = useEntityActions(model, entity.id, { entity })
  const [editing, setEditing] = useState(false)
  const [confirming, setConfirming] = useState(false)

  const formEdit = Boolean(editForm && model.update)
  const showEdit = canEdit(entity) && (formEdit || onEdit !== undefined)
  const showDelete = canDelete(entity) && model.remove !== undefined
  const deleteBlocked = deleteBlockedReason?.(entity) ?? null
  const iconSize = compact ? 14 : 16
  const editLabel = t('shared.editNoun', 'Edit {{noun}}', { noun: model.noun })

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
              {t('common:edit', 'Edit')}
            </Button>
          )
        ) : null}
        {menuItems || showDelete || (showEdit && editInMenu) ? (
          <MoreActionsMenu label={label} compact={compact}>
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
              <Tooltip label={deleteBlocked} disabled={deleteBlocked === null} multiline w={220}>
                <Menu.Item
                  {...dangerMenuItemProps}
                  leftSection={<DeleteIcon size={14} />}
                  // data-disabled rather than disabled: a disabled item gets no
                  // hover, so the tooltip saying why would never show.
                  data-disabled={deleteBlocked !== null ? true : undefined}
                  aria-disabled={deleteBlocked !== null ? true : undefined}
                  closeMenuOnClick={deleteBlocked === null}
                  onClick={() => {
                    if (deleteBlocked === null) setConfirming(true)
                  }}
                >
                  {t('ui.deleteNoun', 'Delete {{noun}}', { noun: model.noun })}
                </Menu.Item>
              </Tooltip>
            ) : null}
          </MoreActionsMenu>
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
          what={deleteWhat ?? t('ui.thisNoun', 'this {{noun}}', { noun: model.noun })}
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
