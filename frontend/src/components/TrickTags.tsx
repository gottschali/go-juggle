import { ActionIcon, Badge, Group, Popover, Tooltip } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { assignTag, createTag, fetchTags, removeTag } from '../api/tags'
import { trickLabel } from '../api/tricks'
import type { Tag, Trick } from '../api/types'
import { AddIcon, RemoveIcon } from '../icons'
import { tagColor } from '../lib/tagColor'
import { uuidv7 } from '../lib/uuid'
import { CreatableSelect } from './CreatableSelect'
import { TagSideIcon } from './TagSideIcon'
import { neutralColor } from '../colors'

/**
 * A trick's tags (the user's own): each removable, plus a small add button
 * opening a tag picker that can create tags too. Used in the library's rows
 * and on a trick's page.
 */
export function TrickTags({ trick, assigned }: { trick: Trick; assigned: Tag[] }) {
  const queryClient = useQueryClient()
  const [adding, setAdding] = useState(false)
  const allTagsQuery = useQuery({ queryKey: ['tags'], queryFn: fetchTags })

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['trick-tags', trick.id] })
    queryClient.invalidateQueries({ queryKey: ['tag-assignments'] })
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

  const assignedIds = new Set(assigned.map((t) => t.id))
  const available = (allTagsQuery.data ?? []).filter((t: Tag) => !assignedIds.has(t.id))

  return (
    <Group gap={4} wrap="wrap">
      {assigned.map((tag) => (
        <Badge
          key={tag.id}
          size="sm"
          variant="light"
          color={tagColor(tag.id)}
          leftSection={<TagSideIcon tag={tag} />}
          rightSection={
            <ActionIcon
              size="xs"
              variant="transparent"
              color={neutralColor}
              aria-label={`Remove ${tag.name}`}
              onClick={() => removeMutation.mutate(tag.id)}
            >
              <RemoveIcon size={10} />
            </ActionIcon>
          }
        >
          {tag.name}
        </Badge>
      ))}
      <Popover opened={adding} onChange={setAdding} position="bottom-start" shadow="md" trapFocus>
        <Popover.Target>
          <Tooltip label="Add a tag" disabled={adding}>
            <ActionIcon size="sm" variant="subtle" color={neutralColor} aria-label={`Tag ${trickLabel(trick)}`} onClick={() => setAdding((o) => !o)}>
              <AddIcon size={12} />
            </ActionIcon>
          </Tooltip>
        </Popover.Target>
        <Popover.Dropdown p="xs">
          <CreatableSelect
            placeholder="Tag name"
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
    </Group>
  )
}
