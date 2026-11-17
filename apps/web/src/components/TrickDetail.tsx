import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Button,
  Group,
  NumberInput,
  Paper,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core'
import { useForm, type TransformedValues } from '@mantine/form'
import { AnimatorIcon, DeleteIcon, EditIcon, ForkIcon, ShareIcon } from '../icons'
import { PropCountIcon } from './PropCountIcon'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ErrorAlert } from './ErrorAlert'
import { listQueries } from '../api/lists'
import { tagQueries } from '../api/tags'
import { siteswapQueries } from '../api/siteswap'
import { copyTrick, deleteTrick, trickLabel, trickQueries, updateTrick } from '../api/tricks'
import type { Trick } from '../api/types'
import { useTrickAutofill } from '../hooks/useTrickAutofill'
import { DifficultyPicker } from './DifficultyPicker'
import { DeleteConfirmModal } from './DeleteConfirmModal'
import { LoginButton } from './LoginButton'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { SaveToListMenu } from './SaveToListMenu'
import { ShareButton } from './ShareButton'
import { TrickTags } from './TrickTags'
import { WithPatternPreview } from './PatternPreview'
import { SiteswapInfoTable } from './SiteswapInfoTable'
import { uuidv7 } from '../lib/uuid'
import { TrickProgress } from './TrickProgress'
import { TrickReview } from './TrickReview'
import { AddToUpNextButton } from './AddToUpNextButton'
import { trickHref } from '../lib/routes'
import { fromTrickAnimation, patternAnimatorHref } from '../lib/animatorSettings'
import { dangerColor, difficultyColor, neutralColor, themeVar } from '../colors'
import { errorMessage } from '../api/auth'
import { SectionTitle } from './TrickSectionTitle'
import { TrickLinks } from './TrickLinks'
import { SamePatternTricks, TrickReferences } from './TrickReferences'
import { TrickNoteSection } from './TrickNoteSection'

const siteswapHref = (pattern: string) => `/apps/info?pattern=${encodeURIComponent(pattern)}`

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

/**
 * Share for a trick others can open: one that is not the user's (they
 * read it through a public list), or one of theirs on a public list. A
 * private trick's link would only show strangers a "not public" page, so
 * the button says how to make it shareable instead.
 */
function TrickShareButton({ trick }: { trick: Trick }) {
  const containing = useQuery({ ...trickQueries.lists(trick.id), enabled: trick.owned })
  const lists = useQuery({ ...listQueries.list(), enabled: trick.owned })
  const onPublicList = (containing.data ?? []).some(
    (id) => lists.data?.find((l) => l.id === id)?.visibility === 'public',
  )
  if (!trick.owned || onPublicList) {
    return <ShareButton size={16} content={() => trickShareContent(trick)} />
  }
  return (
    <Tooltip
      multiline
      w={240}
      label="Only you can see this trick. Put it on a public list to share it."
    >
      {/* A disabled button shows no tooltip of its own, so the wrapper carries it. */}
      <span>
        <ActionIcon disabled aria-label="Share (only you can see this trick)">
          <ShareIcon size={16} />
        </ActionIcon>
      </span>
    </Tooltip>
  )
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
export function TrickDetail({ trickId, onDeleted }: { trickId: string; onDeleted: () => void }) {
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
      <Group justify="flex-end" wrap="nowrap">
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
            <TrickShareButton trick={trick} />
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
