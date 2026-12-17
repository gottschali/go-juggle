import {
  Alert,
  Anchor,
  Box,
  Button,
  Card,
  Group,
  Image,
  Loader,
  Menu,
  Pagination,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core'
import {
  AddIcon,
  CompletedIcon,
  CopyIcon,
  ListHeaderImageIcon,
  PasteIcon,
  PublicIcon,
  SaveToListIcon,
  SearchIcon,
  SortDescendingIcon,
} from '../icons'
import { useDebouncedValue, useDisclosure } from '@mantine/hooks'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type MouseEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useBackNavigation } from '../hooks/useBackNavigation'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { errorMessage } from '../api/auth'
import { ErrorAlert } from './ErrorAlert'
import { followList, forkList, listQueries, unfollowList, type DiscoverSort } from '../api/lists'
import type { TrickList } from '../api/types'
import { listOrderOptions, sortLists, type ListOrder } from '../lib/listSort'
import { useUrlState } from '../lib/urlState'
import { CompletionProgress } from './CompletionProgress'
import { ListShareButton } from './ListShareButton'
import { HelpLink } from './HelpLink'
import { ListIcon } from './ListIcon'
import { ListEntries } from './ListEntries'
import { uuidv7 } from '../lib/uuid'
import { ListForm, NewListModal } from './ListForm'
import { ListHeaderImageModal } from './ListHeaderImageModal'
import { PastePatternsModal } from './PastePatternsModal'
import { EntityPage } from './entity/EntityPage'
import { listModel } from './entity/models'
import { PrivateMark } from './PrivateMark'
import { StatusMark } from './StatusMark'
import { LoginButton } from './LoginButton'
import { StartGuestButton } from './StartGuestButton'
import { TemporaryListView } from './TemporaryListView'
import { TrickSwipeView } from './TrickSwipeView'
import { LinkifiedText } from './LinkifiedText'
import { temporaryListFromState } from '../lib/temporaryList'
import { legacyResourceHref, listHref, publicProfileHref } from '../lib/routes'
import { accountName, isGoJuggle } from '../lib/accounts'
import { AccountAvatar } from './UserAvatar'
import { achievedColor, dangerColor, neutralColor, sharedColor } from '../colors'
import earlyEgyptianJugglingArt from '../assets/lists/early-egyptian-juggling-art.jpg'
import fourHandedSiteswapsPhoto from '../assets/lists/four-handed-siteswaps.webp'
import { useTranslation, Trans } from 'react-i18next'
import type { ReactNode } from 'react'
import { entityName } from '../lib/entityName'
import { lowercaseFirst } from '../lib/translationText'
import i18next from 'i18next'

/** The images above built-in lists, by list name, with the credit their licence asks for. */
const builtInHeaders: Record<
  string,
  { src: string; title: string; alt: string; credit: string; license: string; source: string }
> = {
  'Library of Juggling': {
    src: earlyEgyptianJugglingArt,
    get title() {
      return i18next.t('list.earlyEgyptianJugglingArt', 'Early Egyptian juggling art')
    },
    get alt() {
      return i18next.t(
        'list.ancientEgyptianLineDrawingOfFourFigures',
        'Ancient Egyptian line drawing of four figures tossing and catching balls.',
      )
    },
    get credit() {
      return i18next.t(
        'list.oxymoronEnglishWikipediaUploadedTo',
        'Oxymoron (English Wikipedia), uploaded to Commons by Shizhao on 19 May 2006',
      )
    },
    license: 'Public domain',
    source: 'https://commons.wikimedia.org/wiki/File:Early_Egyptian_juggling_art.jpg',
  },
  'Named four-handed siteswaps': {
    src: fourHandedSiteswapsPhoto,
    get title() {
      return i18next.t(
        'list.jugglingClubsManuelAndChristophMitasch11',
        'Juggling Clubs Manuel and Christoph Mitasch 11 club passing',
      )
    },
    get alt() {
      return i18next.t(
        'list.twoJugglersOnAStagePassingElevenOrange',
        'Two jugglers on a stage passing eleven orange clubs between them.',
      )
    },
    credit: 'Cmitasch, cropped',
    get license() {
      return i18next.t('list.creativeCommonsBySaLicense', 'CC BY-SA 3.0')
    },
    source:
      'https://commons.wikimedia.org/wiki/File:Juggling_Clubs_Manuel_and_Christoph_Mitasch_11_club_passing.jpg',
  },
}

/** Who can see a list; nothing for a built-in one, which is public by nature. */
function VisibilityMark({ list }: { list: TrickList }) {
  const { t } = useTranslation()
  if (list.builtIn) return null
  if (list.visibility === 'private') return <PrivateMark />
  return (
    <StatusMark
      icon={PublicIcon}
      color={sharedColor}
      tooltip={
        list.visibility === 'public'
          ? t(
              'list.publicListedForEveryoneToFindSaveAndCopy',
              'Public: listed for everyone to find, save and copy',
            )
          : t(
              'list.sharedByLinkAnyoneWithTheLinkCanSeeItBut',
              'Shared by link: anyone with the link can see it, but it is listed nowhere',
            )
      }
    >
      {list.visibility === 'public' ? t('shared.public', 'Public') : t('list.byLink', 'By link')}
    </StatusMark>
  )
}

const doneMark = (
  <StatusMark icon={CompletedIcon} color={achievedColor}>
    <Trans i18nKey="done">Done</Trans>
  </StatusMark>
)

/** "1/3 goals achieved", or "" for a list without goals. */
function goalStats(list: TrickList): string {
  if (list.goals.length === 0) return ''
  const achieved = list.goals.filter((g) => g.achieved).length
  return i18next.t('shared.achievedCountGoalsAchieved', {
    defaultValue_one: '{{achieved}}/{{count}} goal achieved',
    defaultValue_other: '{{achieved}}/{{count}} goals achieved',
    count: list.goals.length,
    achieved,
  })
}

/**
 * "12 tricks · 1/3 goals achieved · saved 3 times · 1 copy", leaving out zero
 * counts other than tricks, and the tricks too when `withTricks` is false (the
 * list's own page, whose batch actions say how many there are).
 */
function listStats(list: TrickList, withTricks = true): string {
  const parts = withTricks
    ? [
        i18next.t('shared.countTricks', {
          defaultValue_one: '{{count}} trick',
          defaultValue_other: '{{count}} tricks',
          count: list.itemCount,
        }),
      ]
    : []
  const goals = goalStats(list)
  if (goals) parts.push(goals)
  if (list.followerCount > 0)
    parts.push(
      i18next.t('shared.savedCountTimes', {
        defaultValue_one: 'saved once',
        defaultValue_other: 'saved {{count}} times',
        count: list.followerCount,
      }),
    )
  if (list.forkCount > 0)
    parts.push(
      i18next.t('shared.countCopies', {
        defaultValue_one: '{{count}} copy',
        defaultValue_other: '{{count}} copies',
        count: list.forkCount,
      }),
    )
  return parts.join(' · ')
}

/**
 * Save / Saved toggle for someone else's public list: it then sits under
 * Saved in the user's lists, as its owner keeps changing it.
 */
function FollowButton({ list, size = 'xs' }: { list: TrickList; size?: 'xs' | 'compact-xs' }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const toggle = useMutation({
    // Signed out, a guest first, so saving a list needs no sign up.
    meta: { startsGuest: true },
    mutationFn: async () => {
      if (list.following) await unfollowList(list.id)
      else await followList(list.id)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: listQueries.all() })
    },
  })
  return (
    <Button
      size={size}
      variant={list.following ? 'light' : 'filled'}
      leftSection={<SaveToListIcon size={12} />}
      loading={toggle.isPending}
      onClick={(e: MouseEvent) => {
        // Cards are links: saving from one must not open it.
        e.preventDefault()
        e.stopPropagation()
        toggle.mutate()
      }}
    >
      {list.following ? t('shared.saved2', 'Saved') : t('common:save', 'Save')}
    </Button>
  )
}

export function ListCard({ list }: { list: TrickList }) {
  // Built-in lists too: saving one keeps it under Saved in the user's lists.
  const canFollow = !list.owned
  return (
    <Card padding="sm" component={Link} to={listHref(list.id)} style={{ textDecoration: 'none' }}>
      <Stack gap={4}>
        <Group gap="xs" wrap="nowrap" justify="space-between">
          <Group gap="xs" wrap="nowrap" miw={0}>
            <ListIcon name={list.icon} />
            <Text fw={500} truncate>
              {list.name}
            </Text>
          </Group>
          {list.completed ? doneMark : <VisibilityMark list={list} />}
        </Group>
        {list.description ? (
          <Text size="xs" c="dimmed" lineClamp={2}>
            {list.description}
          </Text>
        ) : null}
        <Group gap="xs" justify="space-between" wrap="nowrap">
          <Text size="xs" c="dimmed">
            {listStats(list)}
          </Text>
          {canFollow ? <FollowButton list={list} size="compact-xs" /> : null}
        </Group>
        {list.goals.length > 0 ? (
          <CompletionProgress
            total={list.totalCompletion}
            relative={list.relativeCompletion}
            size="sm"
            withLabel={false}
          />
        ) : null}
      </Stack>
    </Card>
  )
}

export function ListGroup({
  title,
  lists,
  empty,
  order,
  onOrderChange,
  tour,
}: {
  title: string
  lists: TrickList[]
  empty?: ReactNode
  order?: ListOrder
  onOrderChange?: (order: ListOrder) => void
  /** The guided tour's anchor for this group, when it points one out. */
  tour?: string
}) {
  const { t } = useTranslation()
  if (lists.length === 0 && !empty) return null
  const shown = order ? sortLists(lists, order) : lists
  return (
    <Stack gap="xs" data-tour={tour}>
      <Group justify="space-between" gap="xs">
        <Text size="sm" fw={500}>
          {title}
        </Text>
        {order && onOrderChange && lists.length > 1 ? (
          <Select
            size="xs"
            aria-label={t('list.sortTitle', 'Sort {{title}}', { title: title.toLowerCase() })}
            leftSection={<SortDescendingIcon size={14} />}
            data={listOrderOptions}
            value={order}
            onChange={(v) => v && onOrderChange(v as ListOrder)}
            allowDeselect={false}
            w={170}
          />
        ) : null}
      </Group>
      {lists.length === 0 ? (
        empty
      ) : (
        <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing="xs">
          {shown.map((l) => (
            <ListCard key={l.id} list={l} />
          ))}
        </SimpleGrid>
      )}
    </Stack>
  )
}

const DISCOVER_PAGE_SIZE = 12

/**
 * The public lists, the built-in ones among them, a page at a time: the
 * most popular (built-in first, then saves plus copies) or the newest
 * first, filtered by name. The user's own lists are above, not here.
 */
function PublicLists() {
  const { t } = useTranslation()
  // In the address, so back from a list returns to the same page of results.
  const [search, setSearch] = useUrlState('search')
  const [debouncedSearch] = useDebouncedValue(search.trim(), 300)
  const [sort, setSort] = useUrlState('discoverSort')
  const [page, setPage] = useUrlState('page')
  const query = useQuery({
    ...listQueries.discover({
      q: debouncedSearch,
      sort,
      limit: DISCOVER_PAGE_SIZE,
      offset: (page - 1) * DISCOVER_PAGE_SIZE,
    }),
    placeholderData: keepPreviousData,
  })
  const total = query.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / DISCOVER_PAGE_SIZE))

  return (
    <Stack gap="xs" data-tour="builtin-lists">
      <Group justify="space-between" align="flex-end">
        <Text size="sm" fw={500}>
          {t('list.publicLists', 'Public lists')}
        </Text>
        <Group gap="xs" wrap="nowrap">
          <TextInput
            size="xs"
            placeholder={t('list.searchByName', 'Search by name')}
            aria-label={t('list.searchPublicLists', 'Search public lists')}
            leftSection={<SearchIcon size={14} />}
            value={search}
            onChange={(e) => {
              void setSearch(e.currentTarget.value)
              void setPage(null)
            }}
          />
          <SegmentedControl
            size="xs"
            value={sort}
            onChange={(v) => {
              void setSort(v as DiscoverSort)
              void setPage(null)
            }}
            data={[
              { value: 'popular', label: t('list.popular', 'Popular') },
              { value: 'recent', label: t('list.newest', 'Newest') },
            ]}
          />
        </Group>
      </Group>
      {query.isLoading ? <Loader /> : null}
      <ErrorAlert
        error={query.error}
        title={t('shared.unableToLoadNoun', 'Unable to load {{noun}}', {
          noun: lowercaseFirst(t('list.publicLists', 'Public lists')),
        })}
      />
      {query.data && query.data.lists.length === 0 ? (
        <Text size="sm" c="dimmed">
          {debouncedSearch
            ? t(
                'list.noPublicListsMatchDebouncedSearch',
                'No public lists match "{{debouncedSearch}}".',
                { debouncedSearch },
              )
            : t('list.noOneHasSharedAPublicListYet', 'No one has shared a public list yet.')}
        </Text>
      ) : null}
      {query.data && query.data.lists.length > 0 ? (
        <SimpleGrid
          cols={{ base: 1, sm: 2, md: 3 }}
          spacing="xs"
          opacity={query.isPlaceholderData ? 0.6 : 1}
        >
          {query.data.lists.map((l) => (
            <ListCard key={l.id} list={l} />
          ))}
        </SimpleGrid>
      ) : null}
      {pages > 1 ? (
        <Group justify="center">
          <Pagination size="sm" total={pages} value={page} onChange={(p) => void setPage(p)} />
        </Group>
      ) : null}
    </Stack>
  )
}

function ListsOverview() {
  const { t } = useTranslation()
  const [creating, setCreating] = useState(false)
  const [order, setOrder] = useUrlState('listOrder')
  const loggedIn = Boolean(useCurrentUser().data)
  // Without an account this is just the built-in lists.
  const listsQuery = useQuery(listQueries.list())

  const lists = listsQuery.data ?? []
  return (
    <Stack gap="md">
      <Group justify="space-between">
        <Group gap={4}>
          <Title order={4}>{t('shared.trickLists', 'Trick lists')}</Title>
          <HelpLink
            topic="lists"
            label={t(
              'list.whatAListIsForAnOrderYouChooseGoalsOnIts',
              'What a list is for: an order you choose, goals on its items, private or shared',
            )}
          />
        </Group>
        {loggedIn ? (
          <Button size="xs" leftSection={<AddIcon size={14} />} onClick={() => setCreating(true)}>
            {t('shared.newEntity', 'New {{entity}}', { entity: entityName('list', 1) })}
          </Button>
        ) : (
          <StartGuestButton
            label={t('shared.newEntity', 'New {{entity}}', { entity: entityName('list', 1) })}
            leftSection={<AddIcon size={14} />}
            onStarted={() => setCreating(true)}
          />
        )}
      </Group>
      <NewListModal opened={creating} onClose={() => setCreating(false)} />

      {listsQuery.isLoading ? <Loader /> : null}
      <ErrorAlert
        error={listsQuery.error}
        title={t('shared.unableToLoadNoun', 'Unable to load {{noun}}', {
          noun: entityName('list', 2),
        })}
      />
      {listsQuery.data ? (
        <>
          {loggedIn ? (
            <ListGroup
              title={t('shared.yourNoun', 'Your {{noun}}', { noun: entityName('list', 2) })}
              lists={lists.filter((l) => l.owned)}
              empty={
                <Stack gap={2}>
                  <Text size="sm" c="dimmed">
                    {t('shared.noEntitiesYet', 'No {{entity}} yet.', {
                      entity: entityName('list', 0),
                    })}
                  </Text>
                  <Text size="sm" c="dimmed">
                    {t(
                      'list.createListToCollectAndOrderTricks',
                      'Create one to collect tricks, order them, and set goals on them.',
                    )}
                  </Text>
                </Stack>
              }
              order={order}
              onOrderChange={(o) => void setOrder(o)}
            />
          ) : null}
          <ListGroup title={t('shared.saved2', 'Saved')} lists={lists.filter((l) => l.following)} />
        </>
      ) : null}
      <PublicLists />
    </Stack>
  )
}

/** Copies the list into a new private list of the user's and opens the copy. */
function ForkButton({ list }: { list: TrickList }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const fork = useMutation({
    meta: { startsGuest: true },
    mutationFn: () => forkList(list.id, uuidv7()),
    onSuccess: (copy) => {
      queryClient.invalidateQueries({ queryKey: listQueries.all() })
      navigate(listHref(copy.id))
    },
  })
  return (
    <Tooltip
      label={t(
        'list.copyThisListIntoYourOwnListsToChangeItAs',
        'Copy this list into your own lists, to change it as you like',
      )}
    >
      <Button
        size="xs"
        variant="light"
        leftSection={<CopyIcon size={14} />}
        onClick={() => fork.mutate()}
        loading={fork.isPending}
      >
        {t('common:copy', 'Copy')}
      </Button>
    </Tooltip>
  )
}

/**
 * An experiment: the list as full-screen trick cards (TrickSwipeView,
 * ?view=swipe), opened from ListEntries' "Swipe through" on a phone. Drop
 * this, its use below and ListEntries' `onSwipe` to remove it.
 */
function SwipeView({ list, onClose }: { list: TrickList; onClose: () => void }) {
  const entriesQuery = useQuery(listQueries.entries(list.id))
  if (!entriesQuery.data) return null
  return (
    <TrickSwipeView
      title={list.name}
      listId={list.visibility !== 'private' ? list.id : undefined}
      entries={entriesQuery.data}
      onClose={onClose}
    />
  )
}

/**
 * Who shared someone else's list, under its title: their profile icon and
 * name, the name linking to their profile when it is public.
 */
function ListOwnerCredit({ list }: { list: TrickList }) {
  const { t } = useTranslation()
  const name = accountName(list.owner, list.builtIn)
  return (
    <Group gap={6} wrap="nowrap">
      <AccountAvatar
        username={list.owner}
        builtIn={list.builtIn}
        src={list.ownerPictureUrl}
        size={20}
      />
      <Text size="xs" c="dimmed">
        {/* A built-in list is Go Juggle's own, or from a site it credits. */}
        {!list.builtIn
          ? t('list.sharedBy', 'Shared by ')
          : isGoJuggle(list.owner, true)
            ? t('shared.builtInto', 'Built into ')
            : t('list.fromThe', 'From the ')}
        {list.ownerProfilePublic ? (
          <Anchor component={Link} to={publicProfileHref(list.owner)} size="xs">
            {name}
          </Anchor>
        ) : (
          name
        )}
      </Text>
    </Group>
  )
}

function ListDetail({ listId, onDeleted }: { listId: string; onDeleted: () => void }) {
  const { t } = useTranslation()
  const user = useCurrentUser().data
  const loggedIn = Boolean(user)
  const listQuery = useQuery(listQueries.detail(listId))
  const [pasting, { open: openPaste, close: closePaste }] = useDisclosure(false)
  const [editingHeader, { open: openHeader, close: closeHeader }] = useDisclosure()
  const [sort, setSort] = useUrlState('listItemSort')
  const [pathView, setPathView] = useUrlState('listPathView')
  const [listsView, setListsView] = useUrlState('listsView')
  const canSetHeader = listQuery.data?.visibility === 'private' || user?.isAdmin

  return (
    <EntityPage
      model={listModel}
      query={listQuery}
      onDeleted={onDeleted}
      editInMenu
      menuItems={
        listQuery.data?.owned
          ? () => (
              <>
                <Menu.Item leftSection={<PasteIcon size={14} />} onClick={openPaste}>
                  {t('shared.pastePatterns', 'Paste patterns')}
                </Menu.Item>
                {canSetHeader || listQuery.data?.headerImageUrl ? (
                  <Menu.Item leftSection={<ListHeaderImageIcon size={14} />} onClick={openHeader}>
                    {t('list.headerImage', 'Header image')}
                  </Menu.Item>
                ) : null}
              </>
            )
          : undefined
      }
      banner={(list) => {
        const builtInHeader = list.builtIn ? builtInHeaders[list.name] : undefined
        if (builtInHeader) {
          return (
            <Box component="figure" m={0}>
              <Image src={builtInHeader.src} alt={builtInHeader.alt} mah={340} fit="contain" />
              <Box component="figcaption" mt={4}>
                <details>
                  <Text component="summary" size="xs" c="dimmed" style={{ cursor: 'pointer' }}>
                    {t('shared.imageCredit', 'Image credit')}
                  </Text>
                  <Text size="xs" c="dimmed" mt={4}>
                    <Anchor
                      href={builtInHeader.source}
                      target="_blank"
                      rel="noopener noreferrer"
                      size="xs"
                    >
                      {builtInHeader.title}
                    </Anchor>
                    {' · '}
                    {builtInHeader.credit}
                    {' · '}
                    {builtInHeader.license}
                  </Text>
                </details>
              </Box>
            </Box>
          )
        }
        return list.headerImageUrl ? (
          <Image
            src={list.headerImageUrl}
            alt=""
            h={{ base: 120, sm: 190 }}
            fit="cover"
            radius="md"
          />
        ) : null
      }}
      title={(list) => list.name}
      icon={(list) => <ListIcon name={list.icon} size={22} />}
      badges={(list) => (
        <>
          {/* An owner's own list gets its visibility on the Share button, and a
              built-in one says so in its credit below the title. */}
          {list.owned ? null : <VisibilityMark list={list} />}
          {list.completed ? doneMark : null}
        </>
      )}
      actions={(list) =>
        list.owned ? (
          list.builtIn ? null : (
            <ListShareButton list={list} />
          )
        ) : (
          <Group gap={4} wrap="nowrap">
            <FollowButton list={list} />
            <ForkButton list={list} />
          </Group>
        )
      }
      canEdit={(list) => list.owned}
      canDelete={(list) => list.owned}
      editForm={(list, form) => (
        <ListForm
          key={list.updatedAt}
          initial={list}
          submitLabel={t('common:save', 'Save')}
          pending={form.pending}
          error={form.error}
          onSubmit={form.submit}
        />
      )}
      renderError={(error) =>
        loggedIn ? (
          <Alert
            color={dangerColor}
            title={t('shared.unableToLoadNoun', 'Unable to load {{noun}}', {
              noun: entityName('list', 1),
            })}
          >
            {errorMessage(error)}
          </Alert>
        ) : (
          <Alert
            color={neutralColor}
            title={t('list.thisListIsntPublic', "This list isn't public")}
          >
            <Stack gap="xs" align="flex-start">
              <Text size="sm">
                {t('shared.ifItsYoursLogInToSeeIt', "If it's yours, log in to see it.")}
              </Text>
              <LoginButton />
            </Stack>
          </Alert>
        )
      }
    >
      {(list) => (
        <>
          {list.owned && editingHeader ? (
            <ListHeaderImageModal
              list={list}
              onClose={closeHeader}
              canReplace={Boolean(canSetHeader)}
            />
          ) : null}
          {list.owned ? (
            <PastePatternsModal listId={list.id} opened={pasting} onClose={closePaste} />
          ) : null}
          {list.owner && !list.owned ? <ListOwnerCredit list={list} /> : null}
          {list.description ? <LinkifiedText size="sm">{list.description}</LinkifiedText> : null}
          {list.goals.length > 0 ? (
            <CompletionProgress
              total={list.totalCompletion}
              relative={list.relativeCompletion}
              size="lg"
              // On the labels' line, so the three fit on one row.
              note={
                <Text size="xs" c="dimmed">
                  {listStats(list, false)}
                </Text>
              }
            />
          ) : null}
          <Group gap="xs">
            {list.goals.length === 0 && listStats(list, false) ? (
              <Text size="xs" c="dimmed">
                {listStats(list, false)}
              </Text>
            ) : null}
            {list.forkedFrom ? (
              <Text size="xs" c="dimmed">
                {t('list.copiedFrom', 'Copied from')}{' '}
                <Anchor component={Link} to={listHref(list.forkedFrom.id)} size="xs">
                  {list.forkedFrom.name}
                </Anchor>
              </Text>
            ) : null}
          </Group>
          <ListEntries
            list={list}
            sort={sort}
            onSortChange={setSort}
            view={pathView}
            onViewChange={(v) => void setPathView(v)}
            onSwipe={() => void setListsView('swipe')}
          />
          {listsView === 'swipe' ? (
            <SwipeView list={list} onClose={() => void setListsView(null)} />
          ) : null}
        </>
      )}
    </EntityPage>
  )
}

function ListsOrDetail() {
  const { listId } = useParams()
  const { leave } = useBackNavigation('/apps/lists')
  const legacy = legacyResourceHref(useLocation().search)
  if (legacy) return <Navigate to={legacy} replace />
  if (listId) {
    return <ListDetail key={listId} listId={listId} onDeleted={leave} />
  }
  return <ListsOverview />
}

/**
 * Trick lists (#9): the user's library (own, saved, and built-in lists),
 * a paginated directory of other users' public lists to save or copy,
 * and a per-list page (/apps/lists/<id>) to add, remove, and drag tricks into
 * order. Only the owner can change a list. Other apps can also show
 * results here as an unsaved, temporary list (?view=temporary).
 */
export default function TrickListsPanel() {
  // A temporary list (#92) needs no account: it's never stored.
  const location = useLocation()
  const [view] = useUrlState('listsView')
  const temporary = temporaryListFromState(location.state)
  if (view === 'temporary' && temporary) {
    return <TemporaryListView list={temporary} />
  }
  // Lists can be browsed without an account; only changing them needs one.
  return <ListsOrDetail />
}
