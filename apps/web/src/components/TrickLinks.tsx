import {
  ActionIcon,
  Anchor,
  Button,
  Group,
  Image,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from '@mantine/core'
import { matches, useForm } from '@mantine/form'
import { DeleteIcon } from '../icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { ErrorText } from './ErrorAlert'
import { addTrickLink, removeTrickLink, trickQueries } from '../api/tricks'
import type { LinkKind, Trick, TrickLink } from '../api/types'
import mediaClasses from './TrickMedia.module.css'
import { uuidv7 } from '../lib/uuid'
import { dangerColor } from '../colors'
import { EditableSectionTitle, SectionTitle } from './TrickSectionTitle'

const isImageUrl = (url: string) => /\.(gif|png|jpe?g|webp)(\?.*)?$/i.test(url)

/** Animations known to be drawn on plain white, which can be blended into the page (see TrickMedia.module.css). */
const isOnWhite = (url: string) => /^https?:\/\/(www\.)?libraryofjuggling\.com\//i.test(url)

function LinkItem({
  trickId,
  link,
  editable,
}: {
  trickId: string
  link: TrickLink
  editable: boolean
}) {
  const queryClient = useQueryClient()
  const remove = useMutation({
    mutationFn: () => removeTrickLink(trickId, link.id),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: trickQueries.links(trickId).queryKey }),
  })
  const removeButton = editable ? (
    <ActionIcon
      size="sm"
      color={dangerColor}
      aria-label="Remove link"
      onClick={() => remove.mutate()}
      loading={remove.isPending}
    >
      <DeleteIcon size={14} />
    </ActionIcon>
  ) : null

  if (link.kind === 'media' && isImageUrl(link.url)) {
    return (
      <Stack gap={2}>
        <Image
          src={link.url}
          alt={link.label ?? 'Animation'}
          fit="contain"
          mah={220}
          radius="sm"
          className={isOnWhite(link.url) ? mediaClasses.onWhite : undefined}
        />
        <Group gap={4} justify="space-between" wrap="nowrap">
          <Text size="xs" c="dimmed" truncate>
            {link.label ?? link.url}
          </Text>
          {removeButton}
        </Group>
      </Stack>
    )
  }
  return (
    <Group gap={4} wrap="nowrap">
      <Anchor href={link.url} target="_blank" rel="noreferrer" size="sm" truncate>
        {link.label ?? link.url}
      </Anchor>
      {removeButton}
    </Group>
  )
}

function AddLinkForm({ trickId }: { trickId: string }) {
  const queryClient = useQueryClient()
  const form = useForm({
    mode: 'uncontrolled',
    initialValues: { kind: 'source' as LinkKind, url: '', label: '' },
    validate: {
      url: matches(/^\s*https?:\/\//, 'A link starts with http:// or https://'),
    },
  })

  const add = useMutation({
    mutationFn: ({ kind, url, label }: typeof form.values) =>
      addTrickLink(trickId, {
        id: uuidv7(),
        kind,
        url: url.trim(),
        label: label.trim() || undefined,
      }),
    onSuccess: () => {
      // The kind stays: links often come in a run of one kind.
      form.setValues({ url: '', label: '' })
      queryClient.invalidateQueries({ queryKey: trickQueries.links(trickId).queryKey })
    },
    meta: { showsError: true },
  })

  return (
    <form onSubmit={form.onSubmit((values) => add.mutate(values))}>
      <Stack gap={4}>
        {/* Wraps on a phone: four controls do not fit one row there. */}
        <Group gap={4} align="flex-start">
          <Select
            size="xs"
            w={110}
            aria-label="Link kind"
            key={form.key('kind')}
            {...form.getInputProps('kind')}
            allowDeselect={false}
            data={[
              { value: 'source', label: 'Source' },
              { value: 'media', label: 'Media' },
            ]}
          />
          <TextInput
            size="xs"
            placeholder="https://..."
            aria-label="Link URL"
            key={form.key('url')}
            {...form.getInputProps('url')}
            flex={2}
            miw={180}
          />
          <TextInput
            size="xs"
            placeholder="Label (optional)"
            aria-label="Link label"
            key={form.key('label')}
            {...form.getInputProps('label')}
            flex={1}
            miw={120}
          />
          <Button size="xs" variant="light" type="submit" loading={add.isPending}>
            Add link
          </Button>
        </Group>
        <ErrorText error={add.error} />
      </Stack>
    </form>
  )
}

/**
 * Sources are listed as links; media (gif/image animations) render inline.
 * Removing a link and the add form are for edit mode (or the add button),
 * so a tap while reading cannot delete one.
 */
export function TrickLinks({ trick, editing }: { trick: Trick; editing: boolean }) {
  const linksQuery = useQuery(trickQueries.links(trick.id))
  const [adding, setAdding] = useState(false)
  const links = linksQuery.data ?? []
  const media = links.filter((l) => l.kind === 'media')
  const sources = links.filter((l) => l.kind === 'source')
  if (links.length === 0 && !trick.owned) return null
  const editable = trick.owned && editing

  return (
    <Stack gap={4}>
      {trick.owned ? (
        <EditableSectionTitle
          addLabel="Add a link"
          adding={adding}
          editing={editing}
          onToggle={() => setAdding((a) => !a)}
        >
          Links
        </EditableSectionTitle>
      ) : (
        <SectionTitle>Links</SectionTitle>
      )}
      {media.length > 0 ? (
        <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing="xs">
          {media.map((l) => (
            <LinkItem key={l.id} trickId={trick.id} link={l} editable={editable} />
          ))}
        </SimpleGrid>
      ) : null}
      {sources.map((l) => (
        <LinkItem key={l.id} trickId={trick.id} link={l} editable={editable} />
      ))}
      {links.length === 0 && editable ? (
        <Text size="xs" c="dimmed">
          No links yet.
        </Text>
      ) : null}
      {trick.owned && (editing || adding) ? <AddLinkForm trickId={trick.id} /> : null}
    </Stack>
  )
}
