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

/** The images above built-in lists, by list name, with the credit their licence asks for. */
const builtInHeaders: Record<
  string,
  { src: string; title: string; alt: string; credit: string; license: string; source: string }
> = {
  'Library of Juggling': {
    src: earlyEgyptianJugglingArt,
    title: 'Early Egyptian juggling art',
    alt: 'Ancient Egyptian line drawing of four figures tossing and catching balls.',
    credit: 'Oxymoron (English Wikipedia), uploaded to Commons by Shizhao on 19 May 2006',
    license: 'Public domain',
    source: 'https://commons.wikimedia.org/wiki/File:Early_Egyptian_juggling_art.jpg',
  },
  'Named four-handed siteswaps': {
    src: fourHandedSiteswapsPhoto,
    title: 'Juggling Clubs Manuel and Christoph Mitasch 11 club passing',
    alt: 'Two jugglers on a stage passing eleven orange clubs between them.',
    credit: 'Cmitasch, cropped',
    license: 'CC BY-SA 3.0',
    source:
      'https://commons.wikimedia.org/wiki/File:Juggling_Clubs_Manuel_and_Christoph_Mitasch_11_club_passing.jpg',
  },
}

/** Who can see a list; nothing for a built-in one, which is public by nature. */
function VisibilityMark({ list }: { list: TrickList }) {
  if (list.builtIn) return null
  if (list.visibility === 'private') return <PrivateMark />
  return (
    <StatusMark
      icon={PublicIcon}
      color={sharedColor}
      tooltip={
        list.visibility === 'public'
          ? 'Public: listed for everyone to find, save and copy'
          : 'Shared by link: anyone with the link can see it, but it is listed nowhere'
      }
    >
      {list.visibility === 'public' ? 'Public' : 'By link'}
    </StatusMark>
  )
}

const doneMark = (
  <StatusMark icon={CompletedIcon} color={achievedColor}>
    Done
  </StatusMark>
)

/** "1/3 goals achieved", or "" for a list without goals. */
function goalStats(list: TrickList): string {
  if (list.goals.length === 0) return ''
  const achieved = list.goals.filter((g) => g.achieved).length
  return `${achieved}/${list.goals.length} ${list.goals.length === 1 ? 'goal' : 'goals'} achieved`
}

/**
 * "12 tricks · 1/3 goals achieved · saved 3 times · 1 copy", leaving out zero
 * counts other than tricks, and the tricks too when `withTricks` is false (the
 * list's own page, whose batch actions say how many there are).
 */
function listStats(list: TrickList, withTricks = true): string {
  const parts = withTricks ? [`${list.itemCount} ${list.itemCount === 1 ? 'trick' : 'tricks'}`] : []
  const goals = goalStats(list)
  if (goals) parts.push(goals)
  if (list.followerCount > 0)
    parts.push(list.followerCount === 1 ? 'saved once' : `saved ${list.followerCount} times`)
  if (list.forkCount > 0)
    parts.push(`${list.forkCount} ${list.forkCount === 1 ? 'copy' : 'copies'}`)
  return parts.join(' · ')
}

/**
 * Save / Saved toggle for someone else's public list: it then sits under
 * Saved in the user's lists, as its owner keeps changing it.
 */
function FollowButton({ list, size = 'xs' }: { list: TrickList; size?: 'xs' | 'compact-xs' }) {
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
      {list.following ? 'Saved' : 'Save'}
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
  empty?: string
  order?: ListOrder
  onOrderChange?: (order: ListOrder) => void
  /** The guided tour's anchor for this group, when it points one out. */
  tour?: string
}) {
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
            aria-label={`Sort ${title.toLowerCase()}`}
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
        <Text size="sm" c="dimmed">
          {empty}
        </Text>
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
          Public lists
        </Text>
        <Group gap="xs" wrap="nowrap">
          <TextInput
            size="xs"
            placeholder="Search by name"
            aria-label="Search public lists"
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
              { value: 'popular', label: 'Popular' },
              { value: 'recent', label: 'Newest' },
            ]}
          />
        </Group>
      </Group>
      {query.isLoading ? <Loader /> : null}
      <ErrorAlert error={query.error} title="Unable to load public lists" />
      {query.data && query.data.lists.length === 0 ? (
        <Text size="sm" c="dimmed">
          {debouncedSearch
            ? `No public lists match "${debouncedSearch}".`
            : 'No one has shared a public list yet.'}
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
          <Title order={4}>Trick lists</Title>
          <HelpLink
            topic="lists"
            label="What a list is for: an order you choose, goals on its items, private or shared"
          />
        </Group>
        {loggedIn ? (
          <Button size="xs" leftSection={<AddIcon size={14} />} onClick={() => setCreating(true)}>
            New list
          </Button>
        ) : (
          <StartGuestButton
            label="New list"
            leftSection={<AddIcon size={14} />}
            onStarted={() => setCreating(true)}
          />
        )}
      </Group>
      <NewListModal opened={creating} onClose={() => setCreating(false)} />

      {listsQuery.isLoading ? <Loader /> : null}
      <ErrorAlert error={listsQuery.error} title="Unable to load lists" />
      {listsQuery.data ? (
        <>
          {loggedIn ? (
            <ListGroup
              title="Your lists"
              lists={lists.filter((l) => l.owned)}
              empty="No lists yet. Create one to collect tricks, order them, and set goals on them."
              order={order}
              onOrderChange={(o) => void setOrder(o)}
            />
          ) : null}
          <ListGroup title="Saved" lists={lists.filter((l) => l.following)} />
        </>
      ) : null}
      <PublicLists />
    </Stack>
  )
}

/** Copies the list into a new private list of the user's and opens the copy. */
function ForkButton({ list }: { list: TrickList }) {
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
    <Tooltip label="Copy this list into your own lists, to change it as you like">
      <Button
        size="xs"
        variant="light"
        leftSection={<CopyIcon size={14} />}
        onClick={() => fork.mutate()}
        loading={fork.isPending}
      >
        Copy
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
        {!list.builtIn ? 'Shared by ' : isGoJuggle(list.owner, true) ? 'Built into ' : 'From the '}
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
                  Paste patterns
                </Menu.Item>
                {canSetHeader || listQuery.data?.headerImageUrl ? (
                  <Menu.Item leftSection={<ListHeaderImageIcon size={14} />} onClick={openHeader}>
                    Header image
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
                    Image credit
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
          submitLabel="Save"
          pending={form.pending}
          error={form.error}
          onSubmit={form.submit}
        />
      )}
      renderError={(error) =>
        loggedIn ? (
          <Alert color={dangerColor} title="Unable to load list">
            {errorMessage(error)}
          </Alert>
        ) : (
          <Alert color={neutralColor} title="This list isn't public">
            <Stack gap="xs" align="flex-start">
              <Text size="sm">If it's yours, log in to see it.</Text>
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
                Copied from{' '}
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
