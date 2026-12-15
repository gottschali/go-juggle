import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Button,
  Group,
  Menu,
  NumberInput,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core'
import { useForm } from '@mantine/form'
import {
  AnimatorIcon,
  ArchiveIcon,
  CopyIcon,
  MergeIcon,
  UseCommunityVersionIcon,
  PrivateIcon,
  PublicIcon,
  ReportIcon,
  SaveToListIcon,
  ShareIcon,
} from '../icons'
import { PropCountIcon } from './PropCountIcon'
import { OpenPatternIn } from './OpenPatternIn'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { ErrorAlert } from './ErrorAlert'
import { FeedbackModal } from './FeedbackForm'
import { listQueries } from '../api/lists'
import { tagQueries } from '../api/tags'
import { siteswapQueries } from '../api/siteswap'
import {
  addCommunityTrick,
  copyTrick,
  setTrickLibraryArchived,
  trickLabel,
  trickQueries,
} from '../api/tricks'
import type { Trick } from '../api/types'
import { useTrickAutofill } from '../hooks/useTrickAutofill'
import { DifficultyPicker } from './DifficultyPicker'
import { EntityPage } from './entity/EntityPage'
import { useEntityActions } from './entity/model'
import { trickModel } from './entity/models'
import { LoginButton } from './LoginButton'
import { MergeWithTricksModal } from './MergeWithTricksModal'
import { CommunityMergeModal } from './CommunityMergeModal'
import { SaveSharedTrickModal } from './SaveSharedTrickModal'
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
import { invalidateTrickLibrary } from '../lib/invalidate'
import { listHref, publicProfileHref, trickHref } from '../lib/routes'
import { AccountAvatar } from './UserAvatar'
import { accountName, GO_JUGGLE_USERNAME } from '../lib/accounts'
import { fromTrickAnimation, patternAnimatorHref } from '../lib/animatorSettings'
import { dangerColor, neutralColor } from '../colors'
import { errorMessage } from '../api/auth'
import { SectionTitle } from './TrickSectionTitle'
import { TrickLinks } from './TrickLinks'
import { SamePatternTricks, TrickReferences } from './TrickReferences'
import { TrickNoteSection } from './TrickNoteSection'
import { PublishTrickModal } from './PublishTrickModal'
import { UnpublishTrickModal } from './UnpublishTrickModal'

const siteswapHref = (pattern: string) => `/apps/info?pattern=${encodeURIComponent(pattern)}`

/** Replaces the metadata of an owned trick or a moderated community entry. */
function TrickEditForm({ trick, onDone }: { trick: Trick; onDone: () => void }) {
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
      numProps:
        values.numProps === '' || (trick.community && values.siteswap.trim())
          ? undefined
          : values.numProps,
    }),
  })
  useTrickAutofill({
    name: trick.community ? '' : form.values.name,
    siteswap: trick.community ? '' : form.values.siteswap,
    setName: (name) => form.setFieldValue('name', name),
    setSiteswap: (siteswap) => form.setFieldValue('siteswap', siteswap),
  })

  const { save: mutation } = useEntityActions(trickModel, trick.id, {
    saveMeta: { tourEvent: 'trick-updated' },
  })

  return (
    <form onSubmit={form.onSubmit((fields) => mutation.mutate(fields, { onSuccess: onDone }))}>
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
            disabled={Boolean(trick.community && form.values.siteswap.trim())}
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
function trickShareContent(trick: Trick, listId?: string) {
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
    url: new URL(trickHref(trick.id, listId), window.location.origin).href,
  }
}

/** Shares the public URL or the list link that makes a trick readable. */
function TrickShareButton({ trick, listId }: { trick: Trick; listId?: string }) {
  const containing = useQuery({ ...trickQueries.lists(trick.id), enabled: trick.owned })
  const lists = useQuery({ ...listQueries.list(), enabled: trick.owned })
  const memberships = lists.data?.filter((list) => containing.data?.includes(list.id)) ?? []
  const publicLink = trick.community || memberships.some((list) => list.visibility === 'public')
  const sharedListId = memberships.find((list) => list.visibility === 'shared')?.id
  if (publicLink || sharedListId || !trick.owned) {
    const fromList = publicLink ? undefined : (sharedListId ?? listId)
    return <ShareButton size={16} content={() => trickShareContent(trick, fromList)} />
  }
  return (
    <Tooltip
      multiline
      w={240}
      label="Only you can see this trick. Put it on a shared or public list to share it."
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

function TrickHeader({
  trick,
  loggedIn,
  listId,
}: {
  trick: Trick
  loggedIn: boolean
  listId?: string
}) {
  const shared = !trick.community && !trick.owned
  const sourceList = useQuery({ ...listQueries.detail(listId ?? ''), enabled: shared && !!listId })
  const tagsQuery = useQuery({ ...tagQueries.forTrick(trick.id), enabled: loggedIn })
  const infoQuery = useTrickSiteswapInfo(trick)
  // The trick's own prop count wins; else the pattern's.
  const props = trick.props ?? (infoQuery.data?.valid ? infoQuery.data.props : undefined)

  return (
    <Stack gap={4}>
      <Group gap="xs" align="center">
        {props != null ? (
          <Tooltip label={`${props} ${props === 1 ? 'prop' : 'props'}`}>
            <Group
              gap={4}
              wrap="nowrap"
              c="dimmed"
              role="img"
              aria-label={`${props} ${props === 1 ? 'prop' : 'props'}`}
            >
              <PropCountIcon count={props} size={20} />
              <Text fw={700} size="lg" c="inherit">
                {props}
              </Text>
            </Group>
          </Tooltip>
        ) : null}
        <Title order={3} style={{ overflowWrap: 'anywhere' }}>
          {trickLabel(trick)}
          {trick.community && (
            <>
              {'\u00a0'}
              <Tooltip label="Community" events={{ hover: true, focus: true, touch: true }}>
                <PublicIcon size={16} role="img" aria-label="Community" tabIndex={0} />
              </Tooltip>
            </>
          )}
        </Title>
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
        {/* The user's own tags, right after what the trick is. */}
        {loggedIn ? <TrickTags trick={trick} assigned={tagsQuery.data ?? []} linked /> : null}
      </Group>
      {shared && sourceList.data ? (
        <Text size="sm" c="dimmed">
          From{' '}
          <Anchor component={Link} to={listHref(sourceList.data.id)} inherit>
            {sourceList.data.name}
          </Anchor>
        </Text>
      ) : shared && (!listId || sourceList.isError) ? (
        <Text size="sm" c="dimmed">
          Shared through a list
        </Text>
      ) : null}
      {trick.description ? (
        <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
          {trick.description}
        </Text>
      ) : null}
    </Stack>
  )
}

/** The trick's siteswap, analysed: the same table as the Siteswap Info page. */
function TrickSiteswap({ trick, listId }: { trick: Trick; listId?: string }) {
  const infoQuery = useTrickSiteswapInfo(trick)
  // A trick that links to its records page opens that one, not a search.
  const linksQuery = useQuery(trickQueries.links(trick.id, listId))
  const recordsUrl = linksQuery.data?.find((l) =>
    l.url.startsWith('https://www.juggling-records.com/pattern?'),
  )?.url
  const info = infoQuery.data
  if (!trick.siteswap || !info) return null
  return (
    <Stack gap={4}>
      <Group justify="space-between">
        <SectionTitle>Siteswap</SectionTitle>
        <OpenPatternIn pattern={trick.siteswap} recordsUrl={recordsUrl} />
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

/** The user's tags on the trick, editable like in the library: under the edit form, which hides the header holding them. */
/**
 * Whose a community trick is, at the bottom of its page as a list credits
 * its owner under its title: the juggler who published it, or Go Juggle for
 * one built in. Nothing on the viewer's own or a shared private trick.
 */
function TrickOwnerCredit({ trick }: { trick: Trick }) {
  if (!trick.community) return null
  const username = trick.publishedBy ?? GO_JUGGLE_USERNAME
  const builtIn = !trick.publishedBy
  const name = accountName(username, builtIn)
  return (
    <Group gap={6} wrap="nowrap" mt="md">
      <AccountAvatar
        username={username}
        builtIn={builtIn}
        src={builtIn ? undefined : trick.publisherPictureUrl}
        size={20}
      />
      <Text size="xs" c="dimmed">
        {builtIn ? 'Built into ' : 'Published by '}
        {builtIn || trick.publisherProfilePublic ? (
          <Anchor component={Link} to={publicProfileHref(username)} size="xs">
            {name}
          </Anchor>
        ) : (
          name
        )}
      </Text>
    </Group>
  )
}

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
 * Makes an editable private copy, carrying the list ID for shared tricks.
 */
function CopyTrickMenuItem({ trick, listId }: { trick: Trick; listId?: string }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const copy = useMutation({
    meta: { tourEvent: 'trick-copied', errorTitle: 'Could not copy the trick', startsGuest: true },
    mutationFn: () => copyTrick(trick.id, uuidv7(), listId),
    onSuccess: (copied) => {
      queryClient.invalidateQueries({ queryKey: trickQueries.all() })
      navigate(trickHref(copied.id), { state: { editing: true } })
    },
  })
  return (
    <Tooltip
      label="A second trick, with its links, to edit separately"
      position="left"
      openDelay={400}
    >
      <Menu.Item
        leftSection={<CopyIcon size={14} />}
        onClick={() => copy.mutate()}
        disabled={copy.isPending}
      >
        {trick.owned ? 'Make a copy' : 'Copy to my library'}
      </Menu.Item>
    </Tooltip>
  )
}

/**
 * Merge, below Make a copy: offered when the user has another trick to merge this
 * one with. The dialog is the page's, since a menu's items unmount when it
 * closes.
 */
function MergeTrickMenuItem({ trick, onMerge }: { trick: Trick; onMerge: () => void }) {
  const tricksQuery = useQuery(trickQueries.list())
  const hasOthers = (tricksQuery.data ?? []).some((t) => t.owned && t.id !== trick.id)
  if (!hasOthers) return null
  return (
    <Tooltip label="Merge this trick with others of yours into one" position="left" openDelay={400}>
      <Menu.Item leftSection={<MergeIcon size={14} />} onClick={onMerge}>
        Merge
      </Menu.Item>
    </Tooltip>
  )
}

/**
 * One trick's page, at /apps/tricks/<id>: what it is (metadata, links,
 * related tricks), the user's private notes and lists, and their practice.
 * Shared tricks are read-only, with Copy to my library instead of edit.
 */
export function TrickDetail({
  trickId,
  listId,
  onDeleted,
}: {
  trickId: string
  listId?: string
  onDeleted: () => void
}) {
  const trickQuery = useQuery(trickQueries.detail(trickId, listId))
  // A public trick can be read without an account; everything personal
  // (notes, practice, lists) needs one.
  const user = useCurrentUser().data
  const loggedIn = Boolean(user)
  const personalTrick = Boolean(trickQuery.data?.owned || trickQuery.data?.community)
  const canPractice = loggedIn && personalTrick
  // A shared trick practised earlier keeps showing what was recorded on it.
  const showPersonal = canPractice || (loggedIn && Boolean(trickQuery.data?.hasMyData))
  const queryClient = useQueryClient()
  const { data: membership, isPending: membershipPending } = useQuery({
    ...trickQueries.libraryEntry(trickId),
    enabled: canPractice && trickQuery.data?.id === trickId,
  })
  const updateLibrary = (entry: { archived: boolean }) => {
    queryClient.setQueryData(trickQueries.libraryEntry(trickId).queryKey, entry)
    invalidateTrickLibrary(queryClient)
  }
  const saveToLibrary = useMutation({
    meta: { errorTitle: 'Could not save the trick', tourEvent: 'trick-saved', startsGuest: true },
    mutationFn: async () => {
      if (trickQuery.data?.community) {
        await addCommunityTrick(trickId)
      } else {
        await setTrickLibraryArchived(trickId, false)
      }
      return { id: trickId, archived: false }
    },
    onSuccess: ({ archived }) => updateLibrary({ archived }),
  })
  const archive = useMutation({
    meta: { errorTitle: 'Could not archive the trick' },
    mutationFn: () => setTrickLibraryArchived(trickId, true),
    onSuccess: updateLibrary,
  })
  // A fresh copy opens in edit mode: it was made to be changed.
  const location = useLocation()
  const [editing, setEditing] = useState(() =>
    Boolean((location.state as { editing?: boolean } | null)?.editing),
  )
  const [merging, setMerging] = useState(false)
  const [moderating, setModerating] = useState(false)
  const [savingShared, setSavingShared] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [communityAction, setCommunityAction] = useState<'publish' | 'use' | 'unpublish' | null>(
    null,
  )
  if (trickQuery.data && trickQuery.data.id !== trickId) {
    return (
      <Navigate
        to={trickHref(trickQuery.data.id, trickQuery.data.community ? undefined : listId)}
        replace
      />
    )
  }

  return (
    <EntityPage
      model={trickModel}
      query={trickQuery}
      onDeleted={onDeleted}
      actions={(trick) => (
        <>
          <TrickShareButton trick={trick} listId={listId} />
          {editing ? null : canPractice ? (
            <>
              <AddToUpNextButton trickId={trick.id} trickName={trickLabel(trick)} />
              {membershipPending && trick.community ? (
                <Button size="xs" loading aria-label="Checking your library">
                  Add
                </Button>
              ) : membership?.archived || (trick.community && !membership) ? (
                <Button
                  size="xs"
                  leftSection={<SaveToListIcon size={14} />}
                  onClick={() => saveToLibrary.mutate()}
                  loading={saveToLibrary.isPending}
                  data-tour="copy-trick"
                >
                  {membership?.archived ? 'Restore to library' : 'Add'}
                </Button>
              ) : (
                <SaveToListMenu trickId={trick.id} />
              )}
            </>
          ) : (
            <Button
              size="xs"
              leftSection={<SaveToListIcon size={14} />}
              onClick={() => (trick.community ? saveToLibrary.mutate() : setSavingShared(true))}
              loading={saveToLibrary.isPending}
              data-tour="copy-trick"
            >
              Add
            </Button>
          )}
        </>
      )}
      // The trick turns into its form in place rather than opening a modal.
      onEdit={() => setEditing(true)}
      canEdit={(trick) => !editing && (trick.owned || Boolean(trick.community && user?.isAdmin))}
      canDelete={(trick) => trick.owned}
      menuItems={(trick) => (
        <>
          {trick.siteswap ? (
            <Menu.Item
              component={Link}
              to={patternAnimatorHref(
                trick.siteswap,
                fromTrickAnimation(trick.animation),
                trick.id,
              )}
              leftSection={<AnimatorIcon size={14} />}
            >
              Open in the animator
            </Menu.Item>
          ) : null}
          {trick.owned && !editing && user?.isGuest === false && (
            <>
              <Menu.Item
                leftSection={<PublicIcon size={14} />}
                onClick={() => setCommunityAction('publish')}
              >
                Publish to community
              </Menu.Item>
              <Menu.Item
                leftSection={<UseCommunityVersionIcon size={14} />}
                onClick={() => setCommunityAction('use')}
              >
                Use community version
              </Menu.Item>
            </>
          )}
          {trick.community && user?.isAdmin ? (
            <Menu.Item leftSection={<MergeIcon size={14} />} onClick={() => setModerating(true)}>
              Merge into community trick
            </Menu.Item>
          ) : null}
          {trick.community && (
            <Menu.Item leftSection={<ReportIcon size={14} />} onClick={() => setReporting(true)}>
              Suggest a change or report
            </Menu.Item>
          )}
          {trick.viewerIsPublisher && (
            <Menu.Item
              leftSection={<PrivateIcon size={14} />}
              onClick={() => setCommunityAction('unpublish')}
            >
              Unpublish
            </Menu.Item>
          )}
          {loggedIn && membership && !membership.archived ? (
            <Menu.Item
              leftSection={<ArchiveIcon size={14} />}
              disabled={archive.isPending}
              onClick={() => archive.mutate()}
            >
              Archive
            </Menu.Item>
          ) : null}
          {loggedIn ? <CopyTrickMenuItem trick={trick} listId={listId} /> : null}
          {trick.owned ? (
            <MergeTrickMenuItem trick={trick} onMerge={() => setMerging(true)} />
          ) : null}
        </>
      )}
      deleteWhat={trickQuery.data ? `"${trickLabel(trickQuery.data)}"` : undefined}
      deleteNote={() =>
        "The trick leaves your library and every list it's on, with its links and related tricks."
      }
      renderError={(error) =>
        loggedIn ? (
          <Alert color={dangerColor} title="Unable to load trick">
            {errorMessage(error)}
          </Alert>
        ) : (
          <Alert color={neutralColor} title="This trick isn't public">
            <Stack gap="xs" align="flex-start">
              <Text size="sm">If it's yours, log in to see it.</Text>
              <LoginButton />
            </Stack>
          </Alert>
        )
      }
    >
      {(trick) => (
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
              <TrickHeader trick={trick} loggedIn={showPersonal} listId={listId} />
            </WithPatternPreview>
          )}
          {loggedIn && editing && trick.owned ? <TrickTagsSection trick={trick} /> : null}
          <TrickLinks trick={trick} editing={editing} listId={listId} />
          <TrickReferences trick={trick} editing={editing} listId={listId} />
          {canPractice ? <SamePatternTricks trick={trick} /> : null}
          {showPersonal ? (
            <>
              <TrickNoteSection trickId={trick.id} />
              <TrickProgress trickId={trick.id} props={trick.props} siteswap={trick.siteswap} />
              <TrickReview trick={trick} />
            </>
          ) : null}
          <TrickSiteswap trick={trick} listId={listId} />
          {editing ? null : <TrickOwnerCredit trick={trick} />}
          <FeedbackModal
            opened={reporting}
            title="Suggest a change or report"
            trick={trick}
            onClose={() => setReporting(false)}
          />
          {communityAction === 'unpublish' ? (
            <UnpublishTrickModal trick={trick} onClose={() => setCommunityAction(null)} />
          ) : communityAction ? (
            <PublishTrickModal
              trick={trick}
              mode={communityAction}
              onClose={() => setCommunityAction(null)}
            />
          ) : null}
          {savingShared ? (
            <SaveSharedTrickModal
              trick={trick}
              listId={listId}
              onClose={() => setSavingShared(false)}
            />
          ) : null}
          {moderating ? (
            <CommunityMergeModal trick={trick} onClose={() => setModerating(false)} />
          ) : null}
          {merging ? (
            <MergeWithTricksModal trick={trick} onClose={() => setMerging(false)} />
          ) : null}
        </>
      )}
    </EntityPage>
  )
}
