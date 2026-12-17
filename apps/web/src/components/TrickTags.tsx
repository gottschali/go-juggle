import {
  ActionIcon,
  Anchor,
  Badge,
  Button,
  Group,
  Modal,
  Popover,
  ScrollArea,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useIsMobile } from '../hooks/useIsMobile'
import { matchesSearch } from '../lib/search'
import { Link } from 'react-router-dom'
import { assignTag, createTag, removeTag, tagQueries } from '../api/tags'
import { trickLabel } from '../api/tricks'
import type { Tag, Trick } from '../api/types'
import { RemoveIcon, TagIcon } from '../icons'
import { libraryHref } from '../lib/routes'
import { tagColor } from '../lib/tagColor'
import { uuidv7 } from '../lib/uuid'
import { CreatableSelect } from './CreatableSelect'
import { DeleteConfirmModal } from './DeleteConfirmModal'
import { neutralColor } from '../colors'
import { useTranslation } from 'react-i18next'

/**
 * A trick's tags (the user's own): each removable, plus a small tag button
 * opening a tag picker that can create tags too. Used in the library's rows
 * and on a trick's page, where `linked` makes each tag a link to the
 * library filtered to it.
 */
export function TrickTags({
  trick,
  assigned,
  linked,
}: {
  trick: Trick
  assigned: Tag[]
  linked?: boolean
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<Tag | null>(null)
  const allTagsQuery = useQuery(tagQueries.list())

  const invalidate = () => queryClient.invalidateQueries({ queryKey: tagQueries.all() })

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

  const mobile = useIsMobile()
  const assignedIds = new Set(assigned.map((t) => t.id))
  const available = (allTagsQuery.data ?? []).filter((t: Tag) => !assignedIds.has(t.id))

  return (
    <Group gap={4} wrap="wrap">
      {assigned.map((tag) => (
        <Badge
          key={tag.id}
          size={mobile ? 'lg' : 'sm'}
          color={tagColor(tag)}
          rightSection={
            <ActionIcon
              size={mobile ? 'md' : 'xs'}
              variant="transparent"
              color={neutralColor}
              aria-label={t('trick.removeName', 'Remove {{name}}', { name: tag.name })}
              onClick={() => setRemoving(tag)}
            >
              <RemoveIcon size={mobile ? 14 : 10} />
            </ActionIcon>
          }
        >
          {linked ? (
            <Tooltip
              label={t('trick.tricksTaggedName', 'Tricks tagged {{name}}', { name: tag.name })}
            >
              <Anchor component={Link} to={libraryHref(tag.id)} inherit c="inherit">
                {tag.name}
              </Anchor>
            </Tooltip>
          ) : (
            tag.name
          )}
        </Badge>
      ))}
      {mobile ? (
        <>
          <ActionIcon
            size="input-sm"
            color={neutralColor}
            aria-label={t('trick.tagTrickLabel', 'Tag {{trickLabel}}', {
              trickLabel: trickLabel(trick),
            })}
            onClick={() => setAdding(true)}
          >
            <TagIcon size={18} />
          </ActionIcon>
          <TagSheet
            opened={adding}
            onClose={() => setAdding(false)}
            title={t('trick.tagTrickLabel', 'Tag {{trickLabel}}', {
              trickLabel: trickLabel(trick),
            })}
            available={available}
            onSelect={(tagId) => {
              assignMutation.mutate(tagId)
              setAdding(false)
            }}
            onCreate={(name) => {
              createAndAssignMutation.mutate(name)
              setAdding(false)
            }}
          />
        </>
      ) : (
        <Popover opened={adding} onChange={setAdding} position="bottom-start" trapFocus>
          <Tooltip label={t('trick.addATag', 'Add a tag')} disabled={adding}>
            <Popover.Target>
              <ActionIcon
                size="sm"
                color={neutralColor}
                aria-label={t('trick.tagTrickLabel', 'Tag {{trickLabel}}', {
                  trickLabel: trickLabel(trick),
                })}
                onClick={() => setAdding((o) => !o)}
              >
                <TagIcon size={12} />
              </ActionIcon>
            </Popover.Target>
          </Tooltip>
          <Popover.Dropdown p="xs">
            <CreatableSelect
              placeholder={t('shared.tagName', 'Tag name')}
              aria-label={t('shared.tagName', 'Tag name')}
              size="xs"
              data={available.map((t: Tag) => ({ value: t.id, label: t.name }))}
              value={null}
              onSelect={(tagId) => {
                assignMutation.mutate(tagId)
                setAdding(false)
              }}
              onCreate={(name) => {
                createAndAssignMutation.mutate(name)
                setAdding(false)
              }}
              creating={createAndAssignMutation.isPending}
            />
          </Popover.Dropdown>
        </Popover>
      )}
      <DeleteConfirmModal
        opened={removing !== null}
        onClose={() => setRemoving(null)}
        what={t('trick.theTagVal', 'the tag "{{val}}"', { val: removing?.name ?? '' })}
        verb="remove"
        reversible
        onConfirm={() => (removing ? removeMutation.mutateAsync(removing.id) : Promise.resolve())}
      >
        <Text size="sm">
          {t(
            'trick.tagRemovalExplanation',
            'The tag is removed from {{trick}}. Your other tricks keep it.',
            { trick: trickLabel(trick) },
          )}
        </Text>
      </DeleteConfirmModal>
    </Group>
  )
}

/**
 * The tag picker on a phone: a bottom sheet, which sits above the keyboard,
 * with the tags as buttons big enough to tap, rather than a dropdown that
 * opens under the keyboard. Typing narrows the tags, and offers a new one.
 */
function TagSheet({
  opened,
  onClose,
  title,
  available,
  onSelect,
  onCreate,
}: {
  opened: boolean
  onClose: () => void
  title: string
  available: Tag[]
  onSelect: (tagId: string) => void
  onCreate: (name: string) => void
}) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const trimmed = search.trim()
  const matching = available.filter((t) => matchesSearch(t.name, trimmed))
  const exact = available.find((t) => t.name.toLowerCase() === trimmed.toLowerCase())
  const close = () => {
    setSearch('')
    onClose()
  }
  const select = (tagId: string) => {
    setSearch('')
    onSelect(tagId)
  }
  const create = () => {
    setSearch('')
    onCreate(trimmed)
  }

  return (
    <Modal opened={opened} onClose={close} title={title}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (exact) select(exact.id)
          else if (trimmed) create()
        }}
      >
        <TextInput
          placeholder={t('trick.findOrCreateATag', 'Find or create a tag')}
          aria-label={t('shared.tagName', 'Tag name')}
          value={search}
          onChange={(e) => setSearch(e.currentTarget.value)}
          enterKeyHint={exact || !trimmed ? 'done' : 'go'}
          mb="sm"
        />
      </form>
      <ScrollArea.Autosize mah="40dvh">
        <Group gap="xs">
          {matching.map((tag) => (
            <Button
              key={tag.id}
              variant="light"
              color={tagColor(tag)}
              onClick={() => select(tag.id)}
            >
              {tag.name}
            </Button>
          ))}
          {trimmed && !exact ? (
            <Button variant="default" onClick={create}>
              {t('shared.createTrimmed', '+ Create "{{trimmed}}"', { trimmed })}
            </Button>
          ) : null}
          {matching.length === 0 && (!trimmed || exact) ? (
            <Text size="sm" c="dimmed">
              {t(
                'trick.noOtherTagsYetTypeANameToCreateOne',
                'No other tags yet: type a name to create one.',
              )}
            </Text>
          ) : null}
        </Group>
      </ScrollArea.Autosize>
    </Modal>
  )
}
