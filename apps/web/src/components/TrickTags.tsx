import { ActionIcon, Anchor, Badge, Group, Popover, Text, Tooltip } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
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

  const assignedIds = new Set(assigned.map((t) => t.id))
  const available = (allTagsQuery.data ?? []).filter((t: Tag) => !assignedIds.has(t.id))

  return (
    <Group gap={4} wrap="wrap">
      {assigned.map((tag) => (
        <Badge
          key={tag.id}
          size="sm"
          color={tagColor(tag)}
          rightSection={
            <ActionIcon
              size="xs"
              variant="transparent"
              color={neutralColor}
              aria-label={`Remove ${tag.name}`}
              onClick={() => setRemoving(tag)}
            >
              <RemoveIcon size={10} />
            </ActionIcon>
          }
        >
          {linked ? (
            <Tooltip label={`Tricks tagged ${tag.name}`}>
              <Anchor component={Link} to={libraryHref(tag.id)} inherit c="inherit">
                {tag.name}
              </Anchor>
            </Tooltip>
          ) : (
            tag.name
          )}
        </Badge>
      ))}
      <Popover opened={adding} onChange={setAdding} position="bottom-start" trapFocus>
        <Tooltip label="Add a tag" disabled={adding}>
          <Popover.Target>
            <ActionIcon
              size="sm"
              color={neutralColor}
              aria-label={`Tag ${trickLabel(trick)}`}
              onClick={() => setAdding((o) => !o)}
            >
              <TagIcon size={12} />
            </ActionIcon>
          </Popover.Target>
        </Tooltip>
        <Popover.Dropdown p="xs">
          <CreatableSelect
            placeholder="Tag name"
            aria-label="Tag name"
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
      <DeleteConfirmModal
        opened={removing !== null}
        onClose={() => setRemoving(null)}
        what={`the tag "${removing?.name ?? ''}"`}
        verb="Remove"
        reversible
        onConfirm={() => (removing ? removeMutation.mutateAsync(removing.id) : Promise.resolve())}
      >
        <Text size="sm">
          It comes off {trickLabel(trick)} only; your other tricks keep it, and you can add it
          again.
        </Text>
      </DeleteConfirmModal>
    </Group>
  )
}
