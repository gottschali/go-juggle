import { useTrickVisibility } from '../hooks/useTrickVisibility'
import { TrickNotationInput } from './TrickNotationInput'
import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Box,
  Button,
  Flex,
  Group,
  Menu,
  NumberInput,
  Stack,
  Text,
  Textarea,
  TextInput,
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
import { useIsFetching, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useIntersection } from '@mantine/hooks'
import { lazy, Suspense, useState } from 'react'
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
import { PatternPreview } from './PatternPreview'
import { PassingInfo, SiteswapInfoTable } from './SiteswapInfoTable'
import { isPassingNotation } from '../lib/passingInterface'
import { uuidv7 } from '../lib/uuid'
import { TrickProgress } from './TrickProgress'
import { TrickReview } from './TrickReview'
import { AddToUpNextButton } from './AddToUpNextButton'
import { invalidateTrickLibrary } from '../lib/invalidate'
import { listHref, publicProfileHref, trickHref } from '../lib/routes'
import { AccountAvatar } from './UserAvatar'
import { accountName, GO_JUGGLE_USERNAME } from '../lib/accounts'
import {
  fromTrickAnimation,
  patternAnimatorHref,
  animatorPropKind,
  shownWith,
  trickAnimatorProp,
} from '../lib/animatorSettings'
import { dangerColor, neutralColor } from '../colors'
import { errorMessage } from '../api/auth'
import { SectionTitle } from './TrickSectionTitle'
import { TrickLinks } from './TrickLinks'
import { SamePatternTricks, TrickReferences } from './TrickReferences'
import { TrickNoteSection } from './TrickNoteSection'
import { PublishTrickModal } from './PublishTrickModal'
import { UnpublishTrickModal } from './UnpublishTrickModal'
import { useTranslation, Trans } from 'react-i18next'
import { noun } from '../lib/noun'
import { MAX_DIFFICULTY } from '../lib/trickFilter'
import { PropSelect } from './PropPicker'
import { propLabels, type PropKind } from '../lib/props'
import { isAnimatable } from '../lib/patternPreview'
import { spinLabel } from '../lib/spinLabel'
import i18next from 'i18next'
import { failedText } from '../lib/translationText'

// The 3D animator is its own chunk, loaded once its section starts it.
const AnimatorSlot = lazy(() =>
  import('./AnimatorSlot').then((module) => ({ default: module.AnimatorSlot })),
)

const siteswapHref = (pattern: string) => `/apps/info?pattern=${encodeURIComponent(pattern)}`

/** Replaces the metadata of an owned trick or a moderated community entry. */
function TrickEditForm({ trick, onDone }: { trick: Trick; onDone: () => void }) {
  const { t } = useTranslation()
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
      prop: (trick.prop ?? null) as PropKind | null,
    },
    validate: {
      name: (value, values) =>
        !value.trim() && !values.siteswap.trim() ? t('tricks.detail.giveNameSiteswap') : null,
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
      prop: values.prop ?? undefined,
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
          <TextInput label={t('common.name')} {...form.getInputProps('name')} />
          <TrickNotationInput
            value={form.values.siteswap}
            onChange={(value) => form.setFieldValue('siteswap', value)}
            error={form.errors.siteswap}
          />
        </Group>
        <Textarea
          label={t('common.description')}
          autosize
          minRows={2}
          {...form.getInputProps('description')}
        />
        <Group align="flex-end">
          <DifficultyPicker
            value={form.values.difficulty}
            onChange={(v) => form.setFieldValue('difficulty', v)}
          />
          <NumberInput
            label={noun('prop', 2, 'title')}
            min={1}
            disabled={Boolean(trick.community && form.values.siteswap.trim())}
            w={100}
            {...form.getInputProps('numProps')}
            onChange={(v) => form.setFieldValue('numProps', typeof v === 'number' ? v : '')}
          />
          <PropSelect value={form.values.prop} onChange={(v) => form.setFieldValue('prop', v)} />
        </Group>
        {/*
          TODO(#278): the easy animation settings, edited with the trick: a
          club trick's spin (singles, doubles, flats, ...) first, stored in
          its animation like the prop's shape. The Pattern Animator keeps
          the expert controls. A placeholder in development builds only.
        */}
        {import.meta.env.DEV ? (
          <Text size="xs" c="dimmed">
            {t('tricks.detail.animationSettingsTodo')}
          </Text>
        ) : null}
        <ErrorAlert error={mutation.error} title={failedText('save', t('tricks.theTrick'))} />
        <Group gap="xs">
          <Button size="xs" type="submit" loading={mutation.isPending}>
            {t('common.save')}
          </Button>
          <Button size="xs" variant="subtle" onClick={onDone}>
            {t('common.cancel')}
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
    trick.siteswap && trick.siteswap !== trick.name
      ? i18next.t('tricks.siteswap', { siteswap: trick.siteswap })
      : null,
    trick.props != null ? i18next.t('common.countProps', { count: trick.props }) : null,
    trick.difficulty != null
      ? i18next.t('common.difficultyNM', {
          n: trick.difficulty,
          m: MAX_DIFFICULTY,
        })
      : null,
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
  const { t } = useTranslation()
  const { publicLink, sharedListId } = useTrickVisibility(trick)
  if (publicLink || sharedListId || !trick.owned) {
    const fromList = publicLink ? undefined : (sharedListId ?? listId)
    return <ShareButton size={16} content={() => trickShareContent(trick, fromList)} />
  }
  return (
    <Tooltip multiline w={240} label={t('tricks.detail.seeTrickPut')}>
      {/* A disabled button shows no tooltip of its own, so the wrapper carries it. */}
      <span>
        <ActionIcon disabled aria-label={t('tricks.detail.shareSeeTrick')}>
          <ShareIcon size={16} />
        </ActionIcon>
      </span>
    </Tooltip>
  )
}

/** The prop a trick is for and how it is thrown ("Clubs · Doubles"), or null for one that says neither. */
function thrownText(trick: Trick): string | null {
  const type = trickAnimatorProp(trick.animation, trick.prop)
  const kind = trick.prop ?? animatorPropKind(type)
  const { spin } = fromTrickAnimation(trick.animation, trick.prop)
  const parts = [kind ? propLabels[kind] : null, type && spin ? spinLabel(type, spin) : null]
  return parts.filter(Boolean).join(' · ') || null
}

/** A trick's siteswap analysed locally (WASM), or nothing for a trick without one. */
function useTrickSiteswapInfo(trick: Trick) {
  return useQuery({
    ...siteswapQueries.info(trick.siteswap ?? ''),
    enabled: Boolean(trick.siteswap),
  })
}

/** How many props the trick is juggled with, before its name; nothing while unknown. */
function TrickPropCount({ trick }: { trick: Trick }) {
  const { t } = useTranslation()
  const { data: info } = useTrickSiteswapInfo(trick)
  // The trick's own prop count wins; else the pattern's.
  const props = trick.props ?? (info?.valid ? info.props : undefined)
  if (props == null) return null
  return (
    <Tooltip label={t('common.countProps', { count: props })}>
      <Group
        gap={4}
        wrap="nowrap"
        c="dimmed"
        role="img"
        aria-label={t('common.countProps', { count: props })}
      >
        <PropCountIcon count={props} size={20} />
        <Text fw={700} size="lg" c="inherit">
          {props}
        </Text>
      </Group>
    </Tooltip>
  )
}

/** The trick's name, a community one's with the globe. */
function TrickTitle({ trick }: { trick: Trick }) {
  const { t } = useTranslation()
  return (
    <>
      {trickLabel(trick)}
      {trick.community && (
        <>
          {'\u00a0'}
          <Tooltip label={t('tricks.community')} events={{ hover: true, focus: true, touch: true }}>
            <PublicIcon size={16} role="img" aria-label={t('tricks.community')} tabIndex={0} />
          </Tooltip>
        </>
      )}
    </>
  )
}

/** The trick's siteswap after its name, leading to its info page. */
function TrickSiteswapBadge({ siteswap }: { siteswap: string }) {
  const { t } = useTranslation()
  return (
    <Tooltip label={t('tricks.detail.openSiteswapInfo')}>
      <Badge
        component={Link}
        to={siteswapHref(siteswap)}
        size="lg"
        variant="outline"
        // a long one wraps within the badge rather than push the name out
        maw={{ base: '40vw', sm: 320 }}
        h="auto"
        mih={26}
        style={{ textTransform: 'none', cursor: 'pointer' }}
        styles={{ label: { whiteSpace: 'normal', overflowWrap: 'anywhere' } }}
      >
        {siteswap}
      </Badge>
    </Tooltip>
  )
}

/** What the trick is, under its name: how it is thrown, the user's tags, where it is from, its description. */
function TrickSummary({
  trick,
  loggedIn,
  listId,
}: {
  trick: Trick
  loggedIn: boolean
  listId?: string
}) {
  const { t } = useTranslation()
  const shared = !trick.community && !trick.owned
  const sourceList = useQuery({ ...listQueries.detail(listId ?? ''), enabled: shared && !!listId })
  const tagsQuery = useQuery({ ...tagQueries.forTrick(trick.id), enabled: loggedIn })
  const thrown = thrownText(trick)

  return (
    <>
      {thrown ? (
        <Text size="sm" c="dimmed">
          {thrown}
        </Text>
      ) : null}
      {loggedIn ? <TrickTags trick={trick} assigned={tagsQuery.data ?? []} linked /> : null}
      {shared && sourceList.data ? (
        <Text size="sm" c="dimmed">
          {t('common.from')}{' '}
          <Anchor component={Link} to={listHref(sourceList.data.id)} inherit>
            {sourceList.data.name}
          </Anchor>
        </Text>
      ) : shared && (!listId || sourceList.isError) ? (
        <Text size="sm" c="dimmed">
          {t('tricks.detail.sharedThroughList')}
        </Text>
      ) : null}
      {trick.description ? (
        <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
          {trick.description}
        </Text>
      ) : null}
    </>
  )
}

/** The trick's siteswap, analysed: the same table as the Siteswap Info page. */
function TrickSiteswap({ trick, listId }: { trick: Trick; listId?: string }) {
  const { t } = useTranslation()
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
        <SectionTitle>{t('common.siteswap')}</SectionTitle>
        <OpenPatternIn
          pattern={trick.siteswap}
          recordsUrl={recordsUrl}
          animatorHref={patternAnimatorHref(
            trick.siteswap,
            fromTrickAnimation(trick.animation, trick.prop),
            trick.id,
          )}
        />
      </Group>
      {info.valid ? (
        <SiteswapInfoTable info={info} passing={!isPassingNotation(info)} />
      ) : (
        <Text size="xs" c="dimmed">
          {info.error ?? t('common.notValidSiteswap')}
        </Text>
      )}
    </Stack>
  )
}

/** The trick in the 3D animator, thrown as its own animation says, as the Siteswap Info page shows a pattern. */
function TrickAnimation({ trick }: { trick: Trick }) {
  const { t } = useTranslation()
  const info = useTrickSiteswapInfo(trick).data
  // The section's own, slower, playback speed unless the trick sets one.
  const { speed: _, ...animation } = fromTrickAnimation(trick.animation, trick.prop)
  const settings = trick.animation?.speed
    ? { ...animation, speed: trick.animation.speed }
    : animation
  // Starting the 3D scene holds up the page, so it waits until it is scrolled
  // to and the rest of the page has loaded.
  const { ref, entry } = useIntersection<HTMLDivElement>()
  const loading = useIsFetching() > 0
  const [started, setStarted] = useState(false)
  if (entry?.isIntersecting && !loading && !started) setStarted(true)
  if (!trick.siteswap || !info || !isAnimatable(info)) return null
  return (
    // About its height, so the page doesn't jump when it loads.
    <Box ref={ref} mih={420}>
      {started ? (
        <Suspense fallback={null}>
          <AnimatorSlot
            key={trick.updatedAt}
            pattern={trick.siteswap}
            initial={settings}
            trick={trick.id}
            title={<SectionTitle>{t('common.animate')}</SectionTitle>}
          />
        </Suspense>
      ) : null}
    </Box>
  )
}

/**
 * A passing trick's juggler rows and pass table, up with what the trick is
 * rather than at the end of its siteswap's analysis, which then leaves them
 * out. Only for a pattern written for several jugglers: 966, which may be
 * solo too, keeps them in its analysis.
 */
function TrickPassing({ trick }: { trick: Trick }) {
  const { t } = useTranslation()
  const info = useTrickSiteswapInfo(trick).data
  if (!info?.valid || !isPassingNotation(info)) return null
  return (
    <Stack gap={4}>
      <SectionTitle>{t('siteswap.info.passing')}</SectionTitle>
      <PassingInfo info={info} heading={false} />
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
        <Trans
          i18nKey={builtIn ? 'common.builtInto' : 'common.publishedBy'}
          values={{ name }}
          components={{
            owner:
              builtIn || trick.publisherProfilePublic ? (
                <Anchor component={Link} to={publicProfileHref(username)} size="xs">
                  {name}
                </Anchor>
              ) : (
                <span />
              ),
          }}
        />
      </Text>
    </Group>
  )
}

function TrickTagsSection({ trick }: { trick: Trick }) {
  const tagsQuery = useQuery(tagQueries.forTrick(trick.id))
  return (
    <Group gap="xs" align="center">
      <Text size="sm" fw={500}>
        {noun('tag', 2, 'title')}
      </Text>
      <TrickTags trick={trick} assigned={tagsQuery.data ?? []} linked />
    </Group>
  )
}

/**
 * Makes an editable private copy, carrying the list ID for shared tricks.
 */
function CopyTrickMenuItem({ trick, listId }: { trick: Trick; listId?: string }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const copy = useMutation({
    meta: {
      tourEvent: 'trick-copied',
      errorTitle: failedText('copy', t('tricks.theTrick')),
      startsGuest: true,
    },
    mutationFn: () => copyTrick(trick.id, uuidv7(), listId),
    onSuccess: (copied) => {
      queryClient.invalidateQueries({ queryKey: trickQueries.all() })
      navigate(trickHref(copied.id), { state: { editing: true } })
    },
  })
  return (
    <Tooltip label={t('tricks.detail.secondTrickLinks')} position="left" openDelay={400}>
      <Menu.Item
        leftSection={<CopyIcon size={14} />}
        onClick={() => copy.mutate()}
        disabled={copy.isPending}
      >
        {trick.owned ? t('tricks.detail.makeCopy') : t('tricks.copyLibrary')}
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
  const { t } = useTranslation()
  const tricksQuery = useQuery(trickQueries.list())
  const hasOthers = (tricksQuery.data ?? []).some((t) => t.owned && t.id !== trick.id)
  if (!hasOthers) return null
  return (
    <Tooltip label={t('tricks.detail.mergeTrickOthers')} position="left" openDelay={400}>
      <Menu.Item leftSection={<MergeIcon size={14} />} onClick={onMerge}>
        {t('tricks.merge')}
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
  listProp,
  onDeleted,
}: {
  trickId: string
  listId?: string
  /** The prop of the list it was opened from: what a trick done with anything is shown with. */
  listProp?: PropKind
  onDeleted: () => void
}) {
  const { t } = useTranslation()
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
  // Using the community version needs a community trick it can become.
  const publication = useQuery({
    ...trickQueries.publication(trickId),
    enabled: Boolean(trickQuery.data?.owned) && user?.isGuest === false,
  })
  const hasCommunityVersion = Boolean(publication.data?.matches.some((match) => match.canUse))
  const { data: membership, isPending: membershipPending } = useQuery({
    ...trickQueries.libraryEntry(trickId),
    enabled: canPractice && trickQuery.data?.id === trickId,
  })
  const updateLibrary = (entry: { archived: boolean }) => {
    queryClient.setQueryData(trickQueries.libraryEntry(trickId).queryKey, entry)
    invalidateTrickLibrary(queryClient)
  }
  const saveToLibrary = useMutation({
    meta: {
      errorTitle: failedText('save', t('tricks.theTrick')),
      tourEvent: 'trick-saved',
      startsGuest: true,
    },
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
    meta: { errorTitle: failedText('archive', t('tricks.theTrick')) },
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
        to={trickHref(trickQuery.data.id, trickQuery.data.community ? undefined : listId, listProp)}
        replace
      />
    )
  }

  return (
    <EntityPage
      model={trickModel}
      query={trickQuery}
      onDeleted={onDeleted}
      icon={(trick) => (editing ? null : <TrickPropCount trick={trick} />)}
      title={editing ? undefined : (trick) => <TrickTitle trick={shownWith(trick, listProp)} />}
      badges={(trick) =>
        trick.siteswap && !editing ? <TrickSiteswapBadge siteswap={trick.siteswap} /> : null
      }
      actions={(trick) => (
        <>
          <TrickShareButton trick={trick} listId={listId} />
          {editing ? null : canPractice ? (
            <>
              <AddToUpNextButton trickId={trick.id} trickName={trickLabel(trick, listProp)} />
              {membershipPending && trick.community ? (
                <Button size="xs" loading aria-label={t('tricks.detail.checkingLibrary')}>
                  {t('common.add')}
                </Button>
              ) : membership?.archived || (trick.community && !membership) ? (
                <Button
                  size="xs"
                  leftSection={<SaveToListIcon size={14} />}
                  onClick={() => saveToLibrary.mutate()}
                  loading={saveToLibrary.isPending}
                  data-tour="copy-trick"
                >
                  {membership?.archived ? t('tricks.restoreLibrary') : t('common.add')}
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
              {t('common.add')}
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
                fromTrickAnimation(trick.animation, shownWith(trick, listProp).prop),
                trick.id,
              )}
              leftSection={<AnimatorIcon size={14} />}
            >
              {t('tricks.detail.openAnimator')}
            </Menu.Item>
          ) : null}
          {trick.owned && !editing && user?.isGuest === false && (
            <>
              <Menu.Item
                leftSection={<PublicIcon size={14} />}
                onClick={() => setCommunityAction('publish')}
              >
                {t('tricks.publishCommunity')}
              </Menu.Item>
              <Menu.Item
                leftSection={<UseCommunityVersionIcon size={14} />}
                disabled={!hasCommunityVersion}
                onClick={() => setCommunityAction('use')}
              >
                {t('tricks.useCommunityVersion')}
              </Menu.Item>
            </>
          )}
          {trick.community && user?.isAdmin ? (
            <Menu.Item leftSection={<MergeIcon size={14} />} onClick={() => setModerating(true)}>
              {t('tricks.detail.mergeCommunityTrick')}
            </Menu.Item>
          ) : null}
          {trick.community && (
            <Menu.Item leftSection={<ReportIcon size={14} />} onClick={() => setReporting(true)}>
              {t('tricks.detail.suggestChangeReport')}
            </Menu.Item>
          )}
          {trick.viewerIsPublisher && (
            <Menu.Item
              leftSection={<PrivateIcon size={14} />}
              onClick={() => setCommunityAction('unpublish')}
            >
              {t('common.unpublish')}
            </Menu.Item>
          )}
          {loggedIn && membership && !membership.archived ? (
            <Menu.Item
              leftSection={<ArchiveIcon size={14} />}
              disabled={archive.isPending}
              onClick={() => archive.mutate()}
            >
              {t('tricks.detail.archive')}
            </Menu.Item>
          ) : null}
          {loggedIn ? <CopyTrickMenuItem trick={trick} listId={listId} /> : null}
          {trick.owned ? (
            <MergeTrickMenuItem trick={trick} onMerge={() => setMerging(true)} />
          ) : null}
        </>
      )}
      deleteWhat={trickQuery.data ? `"${trickLabel(trickQuery.data)}"` : undefined}
      deleteNote={() => t('tricks.detail.leavesLibrary')}
      renderError={(error) =>
        loggedIn ? (
          <Alert color={dangerColor} title={failedText('load', noun('trick', 1))}>
            {errorMessage(error)}
          </Alert>
        ) : (
          <Alert color={neutralColor} title={t('tricks.detail.isntPublic')}>
            <Stack gap="xs" align="flex-start">
              <Text size="sm">{t('common.logSee')}</Text>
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
            // On a phone the figure stays beside short text and wraps below
            // what needs the width, a description or a video.
            <Flex wrap={{ base: 'wrap', sm: 'nowrap' }} align="flex-start" gap="sm">
              <Stack gap="md" flex={{ base: '1 1 auto', sm: 1 }} miw={0}>
                <TrickSummary
                  trick={shownWith(trick, listProp)}
                  loggedIn={showPersonal}
                  listId={listId}
                />
                <TrickLinks trick={trick} editing={false} listId={listId} />
              </Stack>
              {trick.siteswap ? (
                // the light 2D preview the cards use, not the full animator
                <Box mx="auto">
                  <PatternPreview
                    pattern={trick.siteswap}
                    motion={fromTrickAnimation(trick.animation, trick.prop)}
                    prop={trickAnimatorProp(trick.animation, shownWith(trick, listProp).prop)}
                    figure
                    size={144}
                  />
                </Box>
              ) : null}
            </Flex>
          )}
          {loggedIn && editing && trick.owned ? <TrickTagsSection trick={trick} /> : null}
          {editing ? <TrickLinks trick={trick} editing listId={listId} /> : null}
          <TrickReferences trick={shownWith(trick, listProp)} editing={editing} listId={listId} />
          <TrickPassing trick={trick} />
          {canPractice ? <SamePatternTricks trick={shownWith(trick, listProp)} /> : null}
          {showPersonal ? (
            <>
              <TrickNoteSection trickId={trick.id} />
              <TrickProgress
                trickId={trick.id}
                listProp={trick.prop ? undefined : listProp}
                props={trick.props}
                siteswap={trick.siteswap}
              />
              <TrickReview trick={trick} />
            </>
          ) : null}
          <TrickSiteswap trick={shownWith(trick, listProp)} listId={listId} />
          {editing ? null : <TrickAnimation trick={shownWith(trick, listProp)} />}
          {editing ? null : <TrickOwnerCredit trick={trick} />}
          <FeedbackModal
            opened={reporting}
            title={t('tricks.detail.suggestChangeReport')}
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
