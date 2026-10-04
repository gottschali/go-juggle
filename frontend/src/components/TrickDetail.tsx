import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Button,
  Checkbox,
  Group,
  Image,
  Menu,
  NumberInput,
  Select,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core'
import { useDebouncedCallback } from '@mantine/hooks'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/icons/ArrowLeft'
import { BookmarkSimpleIcon } from '@phosphor-icons/react/dist/icons/BookmarkSimple'
import { CopyIcon } from '@phosphor-icons/react/dist/icons/Copy'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/icons/PencilSimple'
import { TrashIcon } from '@phosphor-icons/react/dist/icons/Trash'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { errorMessage } from '../api/auth'
import { addToList, fetchLists, removeFromList } from '../api/lists'
import {
  addTrickLink,
  addTrickReference,
  copyTrick,
  fetchListsContaining,
  fetchReadableTricks,
  fetchTrick,
  fetchTrickLinks,
  fetchTrickNote,
  fetchTrickReferences,
  removeTrickLink,
  removeTrickReference,
  saveTrickNote,
  trickLabel,
  updateTrick,
} from '../api/tricks'
import type { LinkKind, ReferenceKind, Trick, TrickLink, TrickNote } from '../api/types'
import { ListIcon } from './ListIcon'
import { uuidv7 } from '../lib/uuid'
import { TrickProgress } from './TrickProgress'

const trickHref = (id: string) => `/apps/tricks?trick=${id}`

const isImageUrl = (url: string) => /\.(gif|png|jpe?g|webp)(\?.*)?$/i.test(url)

const referenceKinds: { value: ReferenceKind; label: string }[] = [
  { value: 'prerequisite', label: 'Prerequisites' },
  { value: 'variation', label: 'Variations' },
  { value: 'related', label: 'Related' },
]

/** A section heading, matching the practice sections below it. */
function SectionTitle({ children }: { children: string }) {
  return (
    <Text size="sm" fw={500}>
      {children}
    </Text>
  )
}

/** Edits every field of an owned trick at once (the API replaces them all). */
function TrickEditForm({ trick, onDone }: { trick: Trick; onDone: () => void }) {
  const queryClient = useQueryClient()
  const [name, setName] = useState(trick.name ?? '')
  const [siteswap, setSiteswap] = useState(trick.siteswap ?? '')
  const [description, setDescription] = useState(trick.description ?? '')
  const [difficulty, setDifficulty] = useState<number | ''>(trick.difficulty ?? '')
  const [numProps, setNumProps] = useState<number | ''>(trick.numProps ?? '')
  const [error, setError] = useState<string | null>(null)

  const mutation = useMutation({
    mutationFn: () =>
      updateTrick(trick.id, {
        name: name.trim() || undefined,
        siteswap: siteswap.trim() || undefined,
        description: description.trim() || undefined,
        difficulty: difficulty === '' ? undefined : difficulty,
        numProps: numProps === '' ? undefined : numProps,
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['trick', trick.id], updated)
      queryClient.invalidateQueries({ queryKey: ['tricks'] })
      onDone()
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  return (
    <Stack gap="xs" maw={520}>
      <Group grow align="flex-start">
        <TextInput label="Name" value={name} onChange={(e) => setName(e.currentTarget.value)} />
        <TextInput
          label="Siteswap"
          placeholder="e.g. 531"
          value={siteswap}
          onChange={(e) => setSiteswap(e.currentTarget.value)}
        />
      </Group>
      <Textarea
        label="Description"
        autosize
        minRows={2}
        value={description}
        onChange={(e) => setDescription(e.currentTarget.value)}
      />
      <Group grow>
        <NumberInput
          label="Difficulty (1-10)"
          min={1}
          max={10}
          value={difficulty}
          onChange={(v) => setDifficulty(typeof v === 'number' ? v : '')}
        />
        <NumberInput
          label="Props"
          min={1}
          value={numProps}
          onChange={(v) => setNumProps(typeof v === 'number' ? v : '')}
        />
      </Group>
      {error ? (
        <Alert color="red" title="Could not save trick">
          {error}
        </Alert>
      ) : null}
      <Group gap="xs">
        <Button size="xs" onClick={() => mutation.mutate()} loading={mutation.isPending} disabled={!name.trim() && !siteswap.trim()}>
          Save
        </Button>
        <Button size="xs" variant="subtle" onClick={onDone}>
          Cancel
        </Button>
      </Group>
    </Stack>
  )
}

/** A menu of the user's own lists, each a checkbox toggling the trick's membership. */
function SaveToListMenu({ trickId }: { trickId: string }) {
  const queryClient = useQueryClient()
  const listsQuery = useQuery({ queryKey: ['lists'], queryFn: fetchLists })
  const containingQuery = useQuery({ queryKey: ['trick-lists', trickId], queryFn: () => fetchListsContaining(trickId) })
  const own = (listsQuery.data ?? []).filter((l) => l.owned)
  const containing = new Set(containingQuery.data ?? [])

  const toggle = useMutation({
    mutationFn: ({ listId, add }: { listId: string; add: boolean }) =>
      add ? addToList(listId, trickId) : removeFromList(listId, trickId),
    onSuccess: (_, { listId }) => {
      queryClient.invalidateQueries({ queryKey: ['trick-lists', trickId] })
      queryClient.invalidateQueries({ queryKey: ['lists'] })
      queryClient.invalidateQueries({ queryKey: ['list-entries', listId] })
    },
  })

  return (
    <Menu shadow="md" position="bottom-end" closeOnItemClick={false}>
      <Menu.Target>
        <Button size="xs" variant="light" leftSection={<BookmarkSimpleIcon size={14} />}>
          Save to list{containing.size > 0 ? ` (${containing.size})` : ''}
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        {own.length === 0 ? (
          <Menu.Item component={Link} to="/apps/lists">
            No lists yet. Create one in Trick Lists.
          </Menu.Item>
        ) : (
          own.map((list) => (
            <Menu.Item
              key={list.id}
              leftSection={<ListIcon name={list.icon} size={14} />}
              rightSection={<Checkbox size="xs" checked={containing.has(list.id)} readOnly tabIndex={-1} />}
              onClick={() => toggle.mutate({ listId: list.id, add: !containing.has(list.id) })}
            >
              {list.name}
            </Menu.Item>
          ))
        )}
      </Menu.Dropdown>
    </Menu>
  )
}

function LinkItem({ trickId, link, editable }: { trickId: string; link: TrickLink; editable: boolean }) {
  const queryClient = useQueryClient()
  const remove = useMutation({
    mutationFn: () => removeTrickLink(trickId, link.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['trick-links', trickId] }),
  })
  const removeButton = editable ? (
    <ActionIcon size="sm" color="red" variant="subtle" aria-label="Remove link" onClick={() => remove.mutate()} loading={remove.isPending}>
      <TrashIcon size={14} />
    </ActionIcon>
  ) : null

  if (link.kind === 'media' && isImageUrl(link.url)) {
    return (
      <Stack gap={2}>
        <Image src={link.url} alt={link.label ?? 'Animation'} fit="contain" mah={220} radius="sm" />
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
  const [kind, setKind] = useState<LinkKind>('source')
  const [url, setUrl] = useState('')
  const [label, setLabel] = useState('')
  const [error, setError] = useState<string | null>(null)

  const add = useMutation({
    mutationFn: () => addTrickLink(trickId, { id: uuidv7(), kind, url: url.trim(), label: label.trim() || undefined }),
    onSuccess: () => {
      setUrl('')
      setLabel('')
      setError(null)
      queryClient.invalidateQueries({ queryKey: ['trick-links', trickId] })
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  return (
    <Stack gap={4}>
      <Group gap={4} wrap="nowrap">
        <Select
          size="xs"
          w={110}
          value={kind}
          onChange={(v) => setKind((v ?? 'source') as LinkKind)}
          data={[
            { value: 'source', label: 'Source' },
            { value: 'media', label: 'Media' },
          ]}
        />
        <TextInput size="xs" placeholder="https://..." value={url} onChange={(e) => setUrl(e.currentTarget.value)} flex={2} />
        <TextInput size="xs" placeholder="Label (optional)" value={label} onChange={(e) => setLabel(e.currentTarget.value)} flex={1} />
        <Button size="xs" variant="light" onClick={() => add.mutate()} loading={add.isPending} disabled={!/^https?:\/\//.test(url.trim())}>
          Add link
        </Button>
      </Group>
      {error ? (
        <Text size="xs" c="red">
          {error}
        </Text>
      ) : null}
    </Stack>
  )
}

/** Sources are listed as links; media (gif/image animations) render inline. */
function TrickLinks({ trick }: { trick: Trick }) {
  const linksQuery = useQuery({ queryKey: ['trick-links', trick.id], queryFn: () => fetchTrickLinks(trick.id) })
  const links = linksQuery.data ?? []
  const media = links.filter((l) => l.kind === 'media')
  const sources = links.filter((l) => l.kind === 'source')
  if (links.length === 0 && !trick.owned) return null

  return (
    <Stack gap={4}>
      <SectionTitle>Links</SectionTitle>
      {media.length > 0 ? (
        <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing="xs">
          {media.map((l) => (
            <LinkItem key={l.id} trickId={trick.id} link={l} editable={trick.owned} />
          ))}
        </SimpleGrid>
      ) : null}
      {sources.map((l) => (
        <LinkItem key={l.id} trickId={trick.id} link={l} editable={trick.owned} />
      ))}
      {links.length === 0 ? (
        <Text size="xs" c="dimmed">
          No links yet.
        </Text>
      ) : null}
      {trick.owned ? <AddLinkForm trickId={trick.id} /> : null}
    </Stack>
  )
}

function AddReferenceForm({ trickId }: { trickId: string }) {
  const queryClient = useQueryClient()
  const tricksQuery = useQuery({ queryKey: ['tricks-readable'], queryFn: fetchReadableTricks })
  const [kind, setKind] = useState<ReferenceKind>('prerequisite')
  const [target, setTarget] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const add = useMutation({
    mutationFn: (toTrickId: string) => addTrickReference(trickId, { id: uuidv7(), toTrickId, kind }),
    onSuccess: () => {
      setTarget(null)
      setError(null)
      queryClient.invalidateQueries({ queryKey: ['trick-refs', trickId] })
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  const options = (tricksQuery.data ?? [])
    .filter((t) => t.id !== trickId)
    .map((t) => ({ value: t.id, label: trickLabel(t) }))

  return (
    <Stack gap={4}>
      <Group gap={4} wrap="nowrap">
        <Select
          size="xs"
          w={130}
          value={kind}
          onChange={(v) => setKind((v ?? 'prerequisite') as ReferenceKind)}
          data={[
            { value: 'prerequisite', label: 'Prerequisite' },
            { value: 'variation', label: 'Variation' },
            { value: 'related', label: 'Related' },
          ]}
        />
        <Select
          size="xs"
          placeholder="Pick a trick"
          searchable
          limit={50}
          nothingFoundMessage="No matching trick"
          data={options}
          value={target}
          onChange={setTarget}
          flex={1}
        />
        <Button size="xs" variant="light" onClick={() => target && add.mutate(target)} loading={add.isPending} disabled={!target}>
          Add
        </Button>
      </Group>
      {error ? (
        <Text size="xs" c="red">
          {error}
        </Text>
      ) : null}
    </Stack>
  )
}

/** Prerequisites, variations, and related tricks, each linking to that trick's page. */
function TrickReferences({ trick }: { trick: Trick }) {
  const queryClient = useQueryClient()
  const refsQuery = useQuery({ queryKey: ['trick-refs', trick.id], queryFn: () => fetchTrickReferences(trick.id) })
  const remove = useMutation({
    mutationFn: (refId: string) => removeTrickReference(trick.id, refId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['trick-refs', trick.id] }),
  })
  const refs = refsQuery.data ?? []
  if (refs.length === 0 && !trick.owned) return null

  return (
    <Stack gap={4}>
      <SectionTitle>Related tricks</SectionTitle>
      {referenceKinds.map(({ value, label }) => {
        const ofKind = refs.filter((r) => r.kind === value)
        if (ofKind.length === 0) return null
        return (
          <Group key={value} gap={4} align="baseline">
            <Text size="xs" c="dimmed" w={100}>
              {label}
            </Text>
            {ofKind.map((r) => (
              <Badge
                key={r.id}
                variant="light"
                style={{ textTransform: 'none' }}
                rightSection={
                  trick.owned ? (
                    <ActionIcon size="xs" variant="transparent" color="gray" aria-label={`Remove ${trickLabel(r.trick)}`} onClick={() => remove.mutate(r.id)}>
                      <TrashIcon size={10} />
                    </ActionIcon>
                  ) : null
                }
              >
                <Anchor component={Link} to={trickHref(r.trick.id)} size="xs" inherit>
                  {trickLabel(r.trick)}
                </Anchor>
              </Badge>
            ))}
          </Group>
        )
      })}
      {refs.length === 0 ? (
        <Text size="xs" c="dimmed">
          None yet.
        </Text>
      ) : null}
      {trick.owned ? <AddReferenceForm trickId={trick.id} /> : null}
    </Stack>
  )
}

/**
 * The user's private note and difficulty rating, saved a moment after they
 * stop typing. Mounted once the note has loaded, so its state starts from
 * the saved value.
 */
function NoteEditor({ trickId, saved }: { trickId: string; saved: TrickNote }) {
  const queryClient = useQueryClient()
  const [note, setNote] = useState(saved.note ?? '')
  const [difficulty, setDifficulty] = useState<number | ''>(saved.difficulty ?? '')
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')

  const save = useMutation({
    mutationFn: (next: { note: string; difficulty: number | '' }) =>
      saveTrickNote(trickId, { note: next.note, difficulty: next.difficulty === '' ? undefined : next.difficulty }),
    onMutate: () => setStatus('saving'),
    onSuccess: (data) => {
      queryClient.setQueryData(['trick-note', trickId], data)
      setStatus('saved')
    },
    onError: () => setStatus('error'),
  })
  const debouncedSave = useDebouncedCallback(
    (next: { note: string; difficulty: number | '' }) => save.mutate(next),
    { delay: 800, flushOnUnmount: true },
  )

  return (
    <Stack gap={4}>
      <Group gap="xs" justify="space-between">
        <SectionTitle>My notes</SectionTitle>
        <Text size="xs" c={status === 'error' ? 'red' : 'dimmed'}>
          {status === 'saving' ? 'Saving...' : status === 'saved' ? 'Saved' : status === 'error' ? 'Could not save' : 'Only you can see these'}
        </Text>
      </Group>
      <Group align="flex-start" wrap="nowrap">
        <Textarea
          placeholder="Cues, what to work on, how it felt..."
          autosize
          minRows={2}
          value={note}
          onChange={(e) => {
            const value = e.currentTarget.value
            setNote(value)
            debouncedSave({ note: value, difficulty })
          }}
          flex={1}
        />
        <NumberInput
          label="My difficulty"
          size="xs"
          min={1}
          max={10}
          w={110}
          value={difficulty}
          onChange={(v) => {
            const value = typeof v === 'number' ? v : ''
            setDifficulty(value)
            debouncedSave({ note, difficulty: value })
          }}
        />
      </Group>
    </Stack>
  )
}

function TrickNoteSection({ trickId }: { trickId: string }) {
  const noteQuery = useQuery({ queryKey: ['trick-note', trickId], queryFn: () => fetchTrickNote(trickId) })
  if (!noteQuery.data) return null
  return <NoteEditor trickId={trickId} saved={noteQuery.data} />
}

function TrickHeader({ trick }: { trick: Trick }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const copy = useMutation({
    mutationFn: () => copyTrick(trick.id, uuidv7()),
    onSuccess: (copied) => {
      queryClient.invalidateQueries({ queryKey: ['tricks'] })
      navigate(trickHref(copied.id))
    },
  })

  return (
    <Stack gap={4}>
      <Group gap="xs">
        <Title order={4}>{trickLabel(trick)}</Title>
        {trick.name && trick.siteswap ? (
          <Badge variant="outline" style={{ textTransform: 'none' }}>
            {trick.siteswap}
          </Badge>
        ) : null}
        {trick.numProps != null ? <Badge variant="light">{trick.numProps} props</Badge> : null}
        {trick.difficulty != null ? <Badge variant="light" color="orange">Difficulty {trick.difficulty}/10</Badge> : null}
        {trick.owned ? null : (
          <Tooltip label="Shared through a public or built-in list; copy it to edit your own version">
            <Badge variant="light" color="gray">
              Shared
            </Badge>
          </Tooltip>
        )}
      </Group>
      {trick.description ? (
        <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
          {trick.description}
        </Text>
      ) : null}
      {trick.owned ? null : (
        <Group>
          <Button size="xs" variant="light" leftSection={<CopyIcon size={14} />} onClick={() => copy.mutate()} loading={copy.isPending}>
            Copy to my library
          </Button>
          {copy.isError ? (
            <Text size="xs" c="red">
              {(copy.error as Error).message}
            </Text>
          ) : null}
        </Group>
      )}
    </Stack>
  )
}

/**
 * One trick's page, reached via ?trick=<id>: what it is (metadata, links,
 * related tricks), the user's private notes and lists, and their practice.
 * Shared tricks are read-only, with a copy action instead of edit.
 */
export function TrickDetail({ trickId, onBack }: { trickId: string; onBack: () => void }) {
  const trickQuery = useQuery({ queryKey: ['trick', trickId], queryFn: () => fetchTrick(trickId) })
  const [editing, setEditing] = useState(false)
  const trick = trickQuery.data

  return (
    <Stack gap="md">
      <Group justify="space-between" wrap="nowrap">
        <ActionIcon variant="subtle" aria-label="Back to trick list" onClick={onBack}>
          <ArrowLeftIcon size={16} />
        </ActionIcon>
        {trick ? (
          <Group gap="xs">
            {trick.owned && !editing ? (
              <Button size="xs" variant="subtle" leftSection={<PencilSimpleIcon size={14} />} onClick={() => setEditing(true)}>
                Edit
              </Button>
            ) : null}
            <SaveToListMenu trickId={trick.id} />
          </Group>
        ) : null}
      </Group>

      {trickQuery.error ? (
        <Alert color="red" title="Unable to load trick">
          {(trickQuery.error as Error).message}
        </Alert>
      ) : null}

      {trick ? (
        <>
          {editing ? <TrickEditForm key={trick.updatedAt} trick={trick} onDone={() => setEditing(false)} /> : <TrickHeader trick={trick} />}
          <TrickLinks trick={trick} />
          <TrickReferences trick={trick} />
          <TrickNoteSection trickId={trick.id} />
          <TrickProgress trickId={trick.id} />
        </>
      ) : null}
    </Stack>
  )
}
