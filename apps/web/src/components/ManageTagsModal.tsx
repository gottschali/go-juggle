import {
  ActionIcon,
  Badge,
  Button,
  ColorSwatch,
  Group,
  Modal,
  Popover,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { AddIcon, ColorIcon, DeleteIcon, EditIcon } from '../icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { errorMessage } from '../api/auth'
import { createTag, deleteTag, tagQueries, updateTag } from '../api/tags'
import type { Tag } from '../api/types'
import { tagColor } from '../lib/tagColor'
import { uuidv7 } from '../lib/uuid'
import { DeleteConfirmModal } from './DeleteConfirmModal'
import { HelpLink } from './HelpLink'
import { dangerColor, tagPalette, themeVar } from '../colors'
import { useTranslation } from 'react-i18next'
import { entityName } from '../lib/entityName'

/**
 * Picks a tag's color from the palette, or clears it back to the one
 * derived from its id. The palette is categorical: ten colors a tag can
 * be told apart by, not a scale.
 */
function TagColorPicker({
  tag,
  onPick,
  saving,
}: {
  tag: Tag
  onPick: (color: string) => void
  saving: boolean
}) {
  const { t } = useTranslation()
  return (
    <Popover position="bottom-end">
      <Tooltip label={t('ui.color', 'Color')}>
        <Popover.Target>
          <ActionIcon
            size="sm"
            aria-label={t('ui.colorName', 'Color {{name}}', { name: tag.name })}
            loading={saving}
          >
            <ColorIcon size={14} />
          </ActionIcon>
        </Popover.Target>
      </Tooltip>
      <Popover.Dropdown p="xs">
        <Stack gap={6}>
          <Group gap={6} maw={170}>
            {tagPalette.map((color) => (
              <ColorSwatch
                key={color}
                component="button"
                type="button"
                color={themeVar(color)}
                size={20}
                aria-label={color}
                onClick={() => onPick(color)}
                style={{ cursor: 'pointer' }}
              />
            ))}
          </Group>
          <Button size="xs" variant="subtle" onClick={() => onPick('')} disabled={!tag.color}>
            {t('ui.pickForMe', 'Pick for me')}
          </Button>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}

function TagManageRow({ tag }: { tag: Tag }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(tag.name)
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  const invalidate = () => queryClient.invalidateQueries({ queryKey: tagQueries.all() })

  const renameMutation = useMutation({
    mutationFn: (newName: string) => updateTag(tag.id, { name: newName }),
    onSuccess: () => {
      setEditing(false)
      invalidate()
    },
  })

  const recolorMutation = useMutation({
    mutationFn: (color: string) => updateTag(tag.id, { color }),
    onSuccess: invalidate,
  })

  return (
    <Group gap="xs" wrap="nowrap" justify="space-between">
      {editing ? (
        <Group gap={4} wrap="nowrap" flex={1}>
          <TextInput
            size="xs"
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
            aria-label={t('shared.tagName', 'Tag name')}
            // eslint-disable-next-line jsx-a11y/no-autofocus -- the field the user just asked to edit, not focus moved on page load
            autoFocus
            flex={1}
          />
          <Button
            size="xs"
            onClick={() => renameMutation.mutate(name)}
            loading={renameMutation.isPending}
            disabled={!name.trim()}
          >
            {t('common:save', 'Save')}
          </Button>
          <Button size="xs" variant="subtle" onClick={() => setEditing(false)}>
            {t('common:cancel', 'Cancel')}
          </Button>
        </Group>
      ) : (
        <Badge color={tagColor(tag)}>{tag.name}</Badge>
      )}
      {editing || tag.isFixed ? null : (
        <Group gap={4} wrap="nowrap">
          <TagColorPicker
            tag={tag}
            onPick={(color) => recolorMutation.mutate(color)}
            saving={recolorMutation.isPending}
          />
          <ActionIcon
            size="sm"
            aria-label={t('ui.renameName', 'Rename {{name}}', { name: tag.name })}
            onClick={() => setEditing(true)}
          >
            <EditIcon size={14} />
          </ActionIcon>
          <ActionIcon
            size="sm"
            color={dangerColor}
            aria-label={t('ui.deleteName', 'Delete {{name}}', { name: tag.name })}
            onClick={() => setConfirmingDelete(true)}
          >
            <DeleteIcon size={14} />
          </ActionIcon>
          <DeleteConfirmModal
            opened={confirmingDelete}
            onClose={() => setConfirmingDelete(false)}
            what={t('ui.theTagName', 'the tag "{{name}}"', { name: tag.name })}
            onConfirm={async () => {
              await deleteTag(tag.id)
              invalidate()
            }}
          >
            <Text size="sm">
              {t(
                'ui.itComesOffEveryTrickItsOnTheTricks',
                "It comes off every trick it's on; the tricks themselves stay.",
              )}
            </Text>
          </DeleteConfirmModal>
        </Group>
      )}
      {tag.isFixed && !editing ? (
        <Text size="xs" c="dimmed">
          {t('ui.systemTag', 'system tag')}
        </Text>
      ) : null}
    </Group>
  )
}

/** Creates a tag, to assign to tricks afterwards. */
function AddTagForm({ existing }: { existing: Tag[] }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const trimmed = name.trim()
  const taken = existing.some((t) => t.name.toLowerCase() === trimmed.toLowerCase())

  const create = useMutation({
    mutationFn: () => createTag(uuidv7(), trimmed),
    onSuccess: () => {
      setName('')
      queryClient.invalidateQueries({ queryKey: tagQueries.all() })
    },
    meta: { showsError: true, startsGuest: true },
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
          placeholder={t('ui.newTag', 'New tag')}
          aria-label={t('ui.newTagName', 'New tag name')}
          value={name}
          onChange={(e) => setName(e.currentTarget.value)}
          error={
            taken
              ? t('ui.thereIsAlreadyATagWithThisName', 'There is already a tag with this name')
              : create.error
                ? errorMessage(create.error)
                : null
          }
          flex={1}
        />
        <Button
          size="xs"
          type="submit"
          leftSection={<AddIcon size={14} />}
          loading={create.isPending}
          disabled={!trimmed || taken}
        >
          {t('ui.addTag', 'Add tag')}
        </Button>
      </Group>
    </form>
  )
}

export function ManageTagsModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const tagsQuery = useQuery(tagQueries.list())
  const tags = tagsQuery.data ?? []

  return (
    <Modal opened={opened} onClose={onClose} title={t('shared.manageTags', 'Manage tags')}>
      <Stack gap="xs">
        <Group gap={4}>
          <Text size="xs" c="dimmed">
            {t(
              'ui.labelsYouPutOnTricksToFilterYourLibrary',
              'Labels you put on tricks, to filter your library by.',
            )}
          </Text>
          <HelpLink
            topic="tags"
            label={t(
              'ui.whatTagsAreForAndHowTheyDifferFromLists',
              'What tags are for, and how they differ from lists',
            )}
            size={12}
          />
        </Group>
        <AddTagForm existing={tags} />
        {tags.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('shared.noEntitiesYet', 'No {{entity}} yet.', { entity: entityName('tag', 0) })}
          </Text>
        ) : (
          tags.map((tag) => <TagManageRow key={tag.id} tag={tag} />)
        )}
      </Stack>
    </Modal>
  )
}
