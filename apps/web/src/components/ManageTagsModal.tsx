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
      <Tooltip label={t('tricks.manageTags.color')}>
        <Popover.Target>
          <ActionIcon
            size="sm"
            aria-label={t('tricks.manageTags.colorName', { name: tag.name })}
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
            {t('tricks.manageTags.pick')}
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
            aria-label={t('tricks.tagName')}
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
            {t('common.save')}
          </Button>
          <Button size="xs" variant="subtle" onClick={() => setEditing(false)}>
            {t('common.cancel')}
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
            aria-label={t('tricks.manageTags.renameName', { name: tag.name })}
            onClick={() => setEditing(true)}
          >
            <EditIcon size={14} />
          </ActionIcon>
          <ActionIcon
            size="sm"
            color={dangerColor}
            aria-label={t('tricks.manageTags.deleteName', { name: tag.name })}
            onClick={() => setConfirmingDelete(true)}
          >
            <DeleteIcon size={14} />
          </ActionIcon>
          <DeleteConfirmModal
            opened={confirmingDelete}
            onClose={() => setConfirmingDelete(false)}
            what={t('tricks.manageTags.tagName', { name: tag.name })}
            onConfirm={async () => {
              await deleteTag(tag.id)
              invalidate()
            }}
          >
            <Text size="sm">{t('tricks.manageTags.comesOffTrick')}</Text>
          </DeleteConfirmModal>
        </Group>
      )}
      {tag.isFixed && !editing ? (
        <Text size="xs" c="dimmed">
          {t('tricks.manageTags.systemTag')}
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
          placeholder={t('tricks.manageTags.newTag')}
          aria-label={t('tricks.manageTags.newTagName')}
          value={name}
          onChange={(e) => setName(e.currentTarget.value)}
          error={
            taken
              ? t('tricks.manageTags.alreadyTagName')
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
          {t('tricks.manageTags.addTag')}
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
    <Modal opened={opened} onClose={onClose} title={t('tricks.manageTags2')}>
      <Stack gap="xs">
        <Group gap={4}>
          <Text size="xs" c="dimmed">
            {t('tricks.manageTags.labelsPutTricks')}
          </Text>
          <HelpLink topic="tags" label={t('tricks.manageTags.whatTagsHow')} size={12} />
        </Group>
        <AddTagForm existing={tags} />
        {tags.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('common.noEntityYet', { entity: entityName('tag', 0) })}
          </Text>
        ) : (
          tags.map((tag) => <TagManageRow key={tag.id} tag={tag} />)
        )}
      </Stack>
    </Modal>
  )
}
