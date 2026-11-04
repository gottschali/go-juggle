import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Button,
  Group,
  Image,
  NumberInput,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core'
import { matches, useForm, type TransformedValues } from '@mantine/form'
import { useDebouncedCallback } from '@mantine/hooks'
import { AddIcon, AnimatorIcon, BackIcon, DeleteIcon, EditIcon, ForkIcon } from '../icons'
import { PropCountIcon } from './PropCountIcon'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ErrorAlert, ErrorText } from './ErrorAlert'
import { listQueries } from '../api/lists'
import { tagQueries } from '../api/tags'
import { siteswapQueries } from '../api/siteswap'
import {
  addTrickLink,
  addTrickReference,
  copyTrick,
  deleteTrick,
  removeTrickLink,
  removeTrickReference,
  saveTrickNote,
  trickLabel,
  trickQueries,
  updateTrick,
} from '../api/tricks'
import type {
  LinkKind,
  ReferenceKind,
  Trick,
  TrickLink,
  TrickNote,
  TrickReference,
} from '../api/types'
import { useTrickAutofill } from '../hooks/useTrickAutofill'
import { DifficultyPicker } from './DifficultyPicker'
import { DeleteConfirmModal } from './DeleteConfirmModal'
import { PrivateBadge } from './PrivateBadge'
import mediaClasses from './TrickMedia.module.css'
import { LoginButton } from './LoginButton'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { SaveToListMenu } from './SaveToListMenu'
import { ShareButton } from './ShareButton'
import { TrickTags } from './TrickTags'
import { WithPatternPreview } from './PatternPreview'
import { SiteswapInfoTable } from './SiteswapInfoTable'
import { looseOptionsFilter } from '../lib/search'
import { uuidv7 } from '../lib/uuid'
import { TrickProgress } from './TrickProgress'
import { TrickReview } from './TrickReview'
import { AddToUpNextButton } from './AddToUpNextButton'
import { trickHref } from '../lib/routes'
import { fromTrickAnimation, patternAnimatorHref } from '../lib/animatorSettings'
import { dangerColor, difficultyColor, neutralColor, themeVar } from '../colors'
import { errorMessage } from '../api/auth'

const siteswapHref = (pattern: string) => `/apps/info?pattern=${encodeURIComponent(pattern)}`

const isImageUrl = (url: string) => /\.(gif|png|jpe?g|webp)(\?.*)?$/i.test(url)

/** Animations known to be drawn on plain white, which can be blended into the page (see TrickMedia.module.css). */
const isOnWhite = (url: string) => /^https?:\/\/(www\.)?libraryofjuggling\.com\//i.test(url)

/**
 * How a trick's references are grouped on its page. A reference shows on
 * both its tricks: as stored on the one that holds it (outgoing), and as
 * a backlink on the other (incoming), named from that side.
 */
const referenceGroups: { label: string; matches: (r: TrickReference) => boolean }[] = [
  {
    label: 'Prerequisites',
    matches: (r) => r.kind === 'prerequisite' && r.direction === 'outgoing',
  },
  { label: 'Leads to', matches: (r) => r.kind === 'prerequisite' && r.direction === 'incoming' },
  { label: 'Variations', matches: (r) => r.kind === 'variation' && r.direction === 'outgoing' },
  { label: 'Variation of', matches: (r) => r.kind === 'variation' && r.direction === 'incoming' },
  // Symmetric: either way round, it's one relation.
  { label: 'Related', matches: (r) => r.kind === 'related' },
]

/** A section heading, matching the practice sections below it. */
function SectionTitle({ children }: { children: string }) {
  return (
    <Text size="sm" fw={500}>
      {children}
    </Text>
  )
}

/**
 * A section heading with a small add button beside it, which opens the
 * section's add form. Outside edit mode the forms stay out of the way
 * until asked for; in edit mode they are open and the button is gone.
 */
function EditableSectionTitle({
  children,
  addLabel,
  adding,
  editing,
  onToggle,
}: {
  children: string
  addLabel: string
  adding: boolean
  editing: boolean
  onToggle: () => void
}) {
  return (
    <Group gap={4}>
      <SectionTitle>{children}</SectionTitle>
      {editing ? null : (
        <Tooltip label={adding ? 'Close' : addLabel}>
          <ActionIcon size="sm" aria-label={addLabel} onClick={onToggle}>
            <AddIcon size={12} />
          </ActionIcon>
        </Tooltip>
      )}
    </Group>
  )
}

/** Edits every field of an owned trick at once (the API replaces them all). */
function TrickEditForm({ trick, onDone }: { trick: Trick; onDone: () => void }) {
  const queryClient = useQueryClient()
  // Controlled, unlike the app's other forms: the name and the siteswap
  // fill each other in as the user types (useTrickAutofill), and an
  // uncontrolled input would remount, losing focus, on every fill.
  const form = useForm({
    mode: 'controlled',
    initialValues: {
      name: trick.name ?? '',
      siteswap: trick.siteswap ?? '',
      description: trick.description ?? '',
      difficulty: (trick.difficulty ?? '') as number | '',
      numProps: (trick.numProps ?? '') as number | '',
    },
    validate: {
      name: (value, values) =>
        !value.trim() && !values.siteswap.trim() ? 'Give it a name or a siteswap' : null,
    },
    transformValues: (values) => ({
      name: values.name.trim() || undefined,
      siteswap: values.siteswap.trim() || undefined,
      description: values.description.trim() || undefined,
      difficulty: values.difficulty === '' ? undefined : values.difficulty,
      numProps: values.numProps === '' ? undefined : values.numProps,
    }),
  })
  useTrickAutofill({
    name: form.values.name,
    siteswap: form.values.siteswap,
    setName: (name) => form.setFieldValue('name', name),
    setSiteswap: (siteswap) => form.setFieldValue('siteswap', siteswap),
  })

  const mutation = useMutation({
    meta: { tourEvent: 'trick-updated', showsError: true },
    mutationFn: (fields: TransformedValues<typeof form>) => updateTrick(trick.id, fields),
    onSuccess: (updated) => {
      queryClient.setQueryData(trickQueries.detail(trick.id).queryKey, updated)
      queryClient.invalidateQueries({ queryKey: trickQueries.all() })
      onDone()
    },
  })

  return (
    <form onSubmit={form.onSubmit((fields) => mutation.mutate(fields))}>
      <Stack gap="xs" maw={520} data-tour="trick-edit-form">
        <Group grow align="flex-start">
          <TextInput label="Name" {...form.getInputProps('name')} />
          <TextInput label="Siteswap" placeholder="e.g. 531" {...form.getInputProps('siteswap')} />
        </Group>
        <Textarea label="Description" autosize minRows={2} {...form.getInputProps('description')} />
        <Group align="flex-end">
          <DifficultyPicker
            value={form.values.difficulty}
            onChange={(v) => form.setFieldValue('difficulty', v)}
          />
          <NumberInput
            label="Props"
            min={1}
            w={100}
            {...form.getInputProps('numProps')}
            onChange={(v) => form.setFieldValue('numProps', typeof v === 'number' ? v : '')}
          />
        </Group>
        <ErrorAlert error={mutation.error} title="Could not save trick" />
        <Group gap="xs">
          <Button size="xs" type="submit" loading={mutation.isPending}>
            Save
          </Button>
          <Button size="xs" variant="subtle" onClick={onDone}>
            Cancel
          </Button>
        </Group>
      </Stack>
    </form>
  )
}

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
function TrickLinks({ trick, editing }: { trick: Trick; editing: boolean }) {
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

/**
 * The relations a trick's page can add. The inverse ones (leads to,
 * variation of) are stored on the other trick, as its prerequisite or
 * variation, so they can only point at a trick the user owns.
 */
const relationOptions: { value: string; label: string; kind: ReferenceKind; inverse: boolean }[] = [
  { value: 'prerequisite', label: 'Prerequisite', kind: 'prerequisite', inverse: false },
  { value: 'leads-to', label: 'Leads to', kind: 'prerequisite', inverse: true },
  { value: 'variation', label: 'Variation', kind: 'variation', inverse: false },
  { value: 'variation-of', label: 'Variation of', kind: 'variation', inverse: true },
  { value: 'related', label: 'Related', kind: 'related', inverse: false },
]

function AddReferenceForm({ trickId }: { trickId: string }) {
  const queryClient = useQueryClient()
  const tricksQuery = useQuery(trickQueries.readable())
  const [relation, setRelation] = useState(relationOptions[0])
  const [target, setTarget] = useState<string | null>(null)

  const add = useMutation({
    mutationFn: (otherId: string) =>
      relation.inverse
        ? addTrickReference(otherId, { id: uuidv7(), toTrickId: trickId, kind: relation.kind })
        : addTrickReference(trickId, { id: uuidv7(), toTrickId: otherId, kind: relation.kind }),
    onSuccess: () => {
      setTarget(null)
      queryClient.invalidateQueries({ queryKey: trickQueries.all() })
    },
    meta: { showsError: true },
  })

  const options = (tricksQuery.data ?? [])
    .filter((t) => t.id !== trickId && (!relation.inverse || t.owned))
    .map((t) => ({ value: t.id, label: trickLabel(t) }))

  return (
    <Stack gap={4}>
      <Group gap={4}>
        <Select
          size="xs"
          w={130}
          aria-label="Relation"
          value={relation.value}
          onChange={(v) => {
            const next = relationOptions.find((o) => o.value === v) ?? relationOptions[0]
            setRelation(next)
            // An inverse relation only offers owned tricks.
            if (next.inverse && !tricksQuery.data?.find((t) => t.id === target)?.owned)
              setTarget(null)
          }}
          data={relationOptions.map(({ value, label }) => ({ value, label }))}
          allowDeselect={false}
        />
        <Select
          aria-label="Related trick"
          size="xs"
          placeholder="Pick a trick"
          searchable
          filter={looseOptionsFilter}
          limit={50}
          nothingFoundMessage={
            relation.inverse ? 'No matching trick of yours' : 'No matching trick'
          }
          data={options}
          value={target}
          onChange={setTarget}
          flex={1}
          miw={160}
        />
        <Button
          size="xs"
          variant="light"
          onClick={() => target && add.mutate(target)}
          loading={add.isPending}
          disabled={!target}
        >
          Add
        </Button>
      </Group>
      <ErrorText error={add.error} />
    </Stack>
  )
}

/**
 * Prerequisites, variations, and related tricks, each linking to that
 * trick's page, including the tricks that name this one (the backlinks).
 * A reference can be removed by whoever owns the trick that holds it, in
 * edit mode only: the badges are links, and a remove button beside each
 * was easy to hit by accident.
 */
function TrickReferences({ trick, editing }: { trick: Trick; editing: boolean }) {
  const queryClient = useQueryClient()
  const refsQuery = useQuery(trickQueries.references(trick.id))
  const [adding, setAdding] = useState(false)
  const remove = useMutation({
    mutationFn: (ref: TrickReference) =>
      removeTrickReference(ref.direction === 'outgoing' ? trick.id : ref.trick.id, ref.id),
    // Both tricks list it.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: trickQueries.all() }),
  })
  const refs = refsQuery.data ?? []
  if (refs.length === 0 && !trick.owned) return null
  const removable = (r: TrickReference) =>
    editing && (r.direction === 'outgoing' ? trick.owned : r.trick.owned)

  return (
    <Stack gap={4}>
      {trick.owned ? (
        <EditableSectionTitle
          addLabel="Add a related trick"
          adding={adding}
          editing={editing}
          onToggle={() => setAdding((a) => !a)}
        >
          Related tricks
        </EditableSectionTitle>
      ) : (
        <SectionTitle>Related tricks</SectionTitle>
      )}
      {referenceGroups.map(({ label, matches }) => {
        // A related pair stored both ways shows once.
        const inGroup = refs
          .filter(matches)
          .filter((r, i, all) => all.findIndex((o) => o.trick.id === r.trick.id) === i)
        if (inGroup.length === 0) return null
        return (
          <Group key={label} gap={4} align="baseline">
            <Text size="xs" c="dimmed" w={100}>
              {label}
            </Text>
            {inGroup.map((r) => (
              <Badge
                key={r.id}
                tt="none"
                rightSection={
                  removable(r) ? (
                    <ActionIcon
                      size="xs"
                      variant="transparent"
                      color={neutralColor}
                      aria-label={`Remove ${trickLabel(r.trick)}`}
                      onClick={() => remove.mutate(r)}
                    >
                      <DeleteIcon size={10} />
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
      {refs.length === 0 && editing ? (
        <Text size="xs" c="dimmed">
          None yet.
        </Text>
      ) : null}
      {trick.owned && (editing || adding) ? <AddReferenceForm trickId={trick.id} /> : null}
    </Stack>
  )
}

/**
 * The user's other tricks for the same pattern: 1663 and 6631 are one
 * throw sequence, so each is worth a link from the other. Nothing to show
 * for a trick without a siteswap, or one the user keeps only once.
 */
function SamePatternTricks({ trick }: { trick: Trick }) {
  const patternQuery = useQuery({
    ...trickQueries.pattern(trick.id),
    enabled: Boolean(trick.siteswap),
  })
  const others = patternQuery.data?.tricks ?? []
  if (others.length === 0) return null

  return (
    <Stack gap={4}>
      <SectionTitle>Same pattern</SectionTitle>
      <Group gap={4} align="baseline">
        <Text size="xs" c="dimmed" w={100}>
          {patternQuery.data?.pattern}
        </Text>
        {others.map((t) => (
          <Badge key={t.id} tt="none">
            <Anchor component={Link} to={trickHref(t.id)} size="xs" inherit>
              {trickLabel(t)}
            </Anchor>
          </Badge>
        ))}
      </Group>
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
      saveTrickNote(trickId, {
        note: next.note,
        difficulty: next.difficulty === '' ? undefined : next.difficulty,
      }),
    onMutate: () => setStatus('saving'),
    onSuccess: (data) => {
      queryClient.setQueryData(trickQueries.note(trickId).queryKey, data)
      setStatus('saved')
    },
    onError: () => setStatus('error'),
  })
  const debouncedSave = useDebouncedCallback(
    (next: { note: string; difficulty: number | '' }) => save.mutate(next),
    { delay: 800, flushOnUnmount: true },
  )

  return (
    // Set apart from the trick's published details above: a tinted,
    // dashed box marked private, since only the user sees what's in it.
    <Paper
      p="sm"
      radius="md"
      bg={themeVar(neutralColor, 'light')}
      style={{ borderStyle: 'dashed' }}
    >
      <Stack gap={4}>
        <Group gap="xs" justify="space-between">
          <Group gap="xs">
            <SectionTitle>My notes</SectionTitle>
            <PrivateBadge tooltip="Your notes and difficulty rating are yours alone, even on a shared trick" />
          </Group>
          <Text size="xs" c={status === 'error' ? dangerColor : 'dimmed'}>
            {status === 'saving'
              ? 'Saving...'
              : status === 'saved'
                ? 'Saved'
                : status === 'error'
                  ? 'Could not save'
                  : 'Only you can see these'}
          </Text>
        </Group>
        {/* The rating drops below the note on a phone, rather than squeezing it. */}
        <Group align="flex-start">
          <Textarea
            aria-label="Note"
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
            miw={220}
          />
          <DifficultyPicker
            label="My difficulty"
            height={18}
            value={difficulty}
            onChange={(value) => {
              setDifficulty(value)
              debouncedSave({ note, difficulty: value })
            }}
          />
        </Group>
      </Stack>
    </Paper>
  )
}

function TrickNoteSection({ trickId }: { trickId: string }) {
  const noteQuery = useQuery(trickQueries.note(trickId))
  if (!noteQuery.data) return null
  return <NoteEditor trickId={trickId} saved={noteQuery.data} />
}

/**
 * What sharing a trick sends: its name, then the siteswap and prop count
 * and the start of its description, the bits that say what it is at a
 * glance in a chat message.
 */
function trickShareContent(trick: Trick) {
  const facts = [
    trick.siteswap && trick.siteswap !== trick.name ? `Siteswap ${trick.siteswap}` : null,
    trick.props != null ? `${trick.props} ${trick.props === 1 ? 'prop' : 'props'}` : null,
    trick.difficulty != null ? `difficulty ${trick.difficulty}/10` : null,
  ].filter(Boolean)
  const description = trick.description?.trim()
  const short =
    description && description.length > 160 ? `${description.slice(0, 157)}...` : description
  return {
    title: trickLabel(trick),
    text: [trickLabel(trick), facts.join(', '), short].filter(Boolean).join('\n'),
    url: new URL(trickHref(trick.id), window.location.origin).href,
  }
}

/** A trick's siteswap analysed locally (WASM), or nothing for a trick without one. */
function useTrickSiteswapInfo(trick: Trick) {
  return useQuery({
    ...siteswapQueries.info(trick.siteswap ?? ''),
    enabled: Boolean(trick.siteswap),
  })
}

function TrickHeader({ trick, loggedIn }: { trick: Trick; loggedIn: boolean }) {
  const tagsQuery = useQuery({ ...tagQueries.forTrick(trick.id), enabled: loggedIn })
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const infoQuery = useTrickSiteswapInfo(trick)
  // The trick's own prop count wins; else the pattern's.
  const props = trick.props ?? (infoQuery.data?.valid ? infoQuery.data.props : undefined)
  const copy = useMutation({
    meta: { tourEvent: 'trick-copied' },
    mutationFn: () => copyTrick(trick.id, uuidv7()),
    onSuccess: (copied) => {
      queryClient.invalidateQueries({ queryKey: trickQueries.all() })
      navigate(trickHref(copied.id), { state: { editing: true } })
    },
  })

  return (
    <Stack gap={4}>
      <Group gap="xs" align="center">
        {props != null ? (
          <Tooltip label={`${props} ${props === 1 ? 'prop' : 'props'}`}>
            <Badge
              size="xl"
              radius="sm"
              variant="filled"
              leftSection={<PropCountIcon count={props} size={16} />}
            >
              {props}
            </Badge>
          </Tooltip>
        ) : null}
        <Title order={3}>{trickLabel(trick)}</Title>
        {trick.siteswap ? (
          <Tooltip label="Open in Siteswap Info">
            <Badge
              component={Link}
              to={siteswapHref(trick.siteswap)}
              size="lg"
              variant="outline"
              style={{ textTransform: 'none', cursor: 'pointer' }}
            >
              {trick.siteswap}
            </Badge>
          </Tooltip>
        ) : null}
        {trick.difficulty != null ? (
          <Badge color={difficultyColor}>Difficulty {trick.difficulty}/10</Badge>
        ) : null}
        {trick.owned ? null : (
          <Tooltip label="Shared through a public or built-in list; fork it to edit your own version">
            <Badge color={neutralColor}>Shared</Badge>
          </Tooltip>
        )}
        {/* The user's own tags, right after what the trick is. */}
        {loggedIn ? <TrickTags trick={trick} assigned={tagsQuery.data ?? []} linked /> : null}
      </Group>
      {trick.description ? (
        <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
          {trick.description}
        </Text>
      ) : null}
      {trick.owned || !loggedIn ? null : (
        <Group>
          <Tooltip
            label="Forks this shared trick: your own version, with its links, that you can edit: rename it, change its description, link related tricks. Your notes and practice on it are yours either way."
            multiline
            w={300}
            position="bottom-start"
          >
            <Button
              size="xs"
              variant="light"
              leftSection={<ForkIcon size={14} />}
              onClick={() => copy.mutate()}
              loading={copy.isPending}
              data-tour="copy-trick"
            >
              Fork to my library
            </Button>
          </Tooltip>
          {copy.isError ? (
            <Text size="xs" c={dangerColor}>
              {errorMessage(copy.error)}
            </Text>
          ) : null}
        </Group>
      )}
    </Stack>
  )
}

/** The trick's siteswap, analysed: the same table as the Siteswap Info page. */
function TrickSiteswap({ trick }: { trick: Trick }) {
  const infoQuery = useTrickSiteswapInfo(trick)
  const info = infoQuery.data
  if (!trick.siteswap || !info) return null
  return (
    <Stack gap={4}>
      <Group justify="space-between">
        <SectionTitle>Siteswap</SectionTitle>
        <Anchor component={Link} to={siteswapHref(trick.siteswap)} size="xs">
          Open in Siteswap Info
        </Anchor>
      </Group>
      {info.valid ? (
        <SiteswapInfoTable info={info} />
      ) : (
        <Text size="xs" c="dimmed">
          {info.error ?? 'Not a valid siteswap.'}
        </Text>
      )}
    </Stack>
  )
}

/** The end of an owned trick's page: deleting it, set apart in red, behind the generic confirmation. */
function DangerZone({ trick, onDeleted }: { trick: Trick; onDeleted: () => void }) {
  const queryClient = useQueryClient()
  const [confirming, setConfirming] = useState(false)
  const remove = async () => {
    await deleteTrick(trick.id)
    queryClient.invalidateQueries({ queryKey: trickQueries.all() })
    queryClient.invalidateQueries({ queryKey: listQueries.all() })
    queryClient.removeQueries({ queryKey: trickQueries.allForTrick(trick.id) })
    onDeleted()
  }

  return (
    <Paper p="sm" radius="md" style={{ borderColor: themeVar(dangerColor) }}>
      <Group justify="space-between" gap="sm">
        <Stack gap={0}>
          <Text size="sm" fw={500}>
            Delete this trick
          </Text>
          <Text size="xs" c="dimmed">
            It leaves your library and your lists.
          </Text>
        </Stack>
        <Button
          size="xs"
          color={dangerColor}
          variant="light"
          leftSection={<DeleteIcon size={14} />}
          onClick={() => setConfirming(true)}
        >
          Delete trick
        </Button>
      </Group>
      <DeleteConfirmModal
        opened={confirming}
        onClose={() => setConfirming(false)}
        what={`"${trickLabel(trick)}"`}
        onConfirm={remove}
      >
        <Text size="sm">
          The trick leaves your library and every list it's on, with its links and related tricks.
        </Text>
      </DeleteConfirmModal>
    </Paper>
  )
}

/** The user's tags on the trick, editable like in the library: under the edit form, which hides the header holding them. */
function TrickTagsSection({ trick }: { trick: Trick }) {
  const tagsQuery = useQuery(tagQueries.forTrick(trick.id))
  return (
    <Group gap="xs" align="center">
      <Text size="sm" fw={500}>
        Tags
      </Text>
      <TrickTags trick={trick} assigned={tagsQuery.data ?? []} linked />
    </Group>
  )
}

/**
 * Forks one of the user's own tricks, e.g. to split a trick in two, and
 * opens the fork to edit. Called Fork rather than Copy, which reads as
 * copying to the clipboard.
 */
function ForkOwnTrickButton({ trick }: { trick: Trick }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const copy = useMutation({
    meta: { tourEvent: 'trick-copied' },
    mutationFn: () => copyTrick(trick.id, uuidv7()),
    onSuccess: (copied) => {
      queryClient.invalidateQueries({ queryKey: trickQueries.all() })
      navigate(trickHref(copied.id), { state: { editing: true } })
    },
  })
  return (
    <Tooltip label="Fork this trick: a second one, with its links, to edit separately">
      <Button
        size="xs"
        variant="subtle"
        leftSection={<ForkIcon size={14} />}
        onClick={() => copy.mutate()}
        loading={copy.isPending}
      >
        Fork
      </Button>
    </Tooltip>
  )
}

/**
 * One trick's page, at /apps/tricks/<id>: what it is (metadata, links,
 * related tricks), the user's private notes and lists, and their practice.
 * Shared tricks are read-only, with a fork action instead of edit.
 */
export function TrickDetail({
  trickId,
  onBack,
  onDeleted,
}: {
  trickId: string
  onBack: () => void
  onDeleted: () => void
}) {
  const trickQuery = useQuery(trickQueries.detail(trickId))
  // A public trick can be read without an account; everything personal
  // (notes, practice, lists) needs one.
  const loggedIn = Boolean(useCurrentUser().data)
  // A fresh fork opens in edit mode: it was made to be changed.
  const location = useLocation()
  const [editing, setEditing] = useState(() =>
    Boolean((location.state as { editing?: boolean } | null)?.editing),
  )
  const trick = trickQuery.data

  return (
    <Stack gap="md">
      <Group justify="space-between" wrap="nowrap">
        <ActionIcon aria-label="Back" onClick={onBack}>
          <BackIcon size={16} />
        </ActionIcon>
        {trick ? (
          <Group gap="xs">
            {trick.owned && !editing ? (
              <>
                <ForkOwnTrickButton trick={trick} />
                <Button
                  size="xs"
                  variant="subtle"
                  leftSection={<EditIcon size={14} />}
                  onClick={() => setEditing(true)}
                  data-tour="edit-trick"
                >
                  Edit
                </Button>
              </>
            ) : null}
            {trick.siteswap ? (
              <Tooltip label="Open in the Pattern Animator">
                <ActionIcon
                  component={Link}
                  to={patternAnimatorHref(
                    trick.siteswap,
                    fromTrickAnimation(trick.animation),
                    trick.id,
                  )}
                  aria-label="Open in the Pattern Animator"
                >
                  <AnimatorIcon size={16} />
                </ActionIcon>
              </Tooltip>
            ) : null}
            <ShareButton size={16} content={() => trickShareContent(trick)} />
            {loggedIn ? (
              <>
                <AddToUpNextButton trickId={trick.id} trickName={trickLabel(trick)} />
                <SaveToListMenu trickId={trick.id} />
              </>
            ) : (
              <LoginButton label="Log in to save or practice it" />
            )}
          </Group>
        ) : null}
      </Group>

      {trickQuery.error ? (
        loggedIn ? (
          <Alert color={dangerColor} title="Unable to load trick">
            {errorMessage(trickQuery.error)}
          </Alert>
        ) : (
          <Alert color={neutralColor} title="This trick isn't public">
            <Stack gap="xs" align="flex-start">
              <Text size="sm">If it's yours, log in to see it.</Text>
              <LoginButton />
            </Stack>
          </Alert>
        )
      ) : null}

      {trick ? (
        <>
          {editing ? (
            <TrickEditForm key={trick.updatedAt} trick={trick} onDone={() => setEditing(false)} />
          ) : (
            // The pattern animated at the top of the page: the light 2D
            // preview the cards use, not the full animator.
            <WithPatternPreview
              pattern={trick.siteswap}
              motion={fromTrickAnimation(trick.animation)}
              size={144}
            >
              <TrickHeader trick={trick} loggedIn={loggedIn} />
            </WithPatternPreview>
          )}
          {loggedIn && editing ? <TrickTagsSection trick={trick} /> : null}
          <TrickLinks trick={trick} editing={editing} />
          <TrickReferences trick={trick} editing={editing} />
          {loggedIn ? <SamePatternTricks trick={trick} /> : null}
          {loggedIn ? (
            <>
              <TrickNoteSection trickId={trick.id} />
              <TrickProgress trickId={trick.id} props={trick.props} siteswap={trick.siteswap} />
              <TrickReview trick={trick} />
            </>
          ) : null}
          <TrickSiteswap trick={trick} />
          {trick.owned ? <DangerZone trick={trick} onDeleted={onDeleted} /> : null}
        </>
      ) : null}
    </Stack>
  )
}
