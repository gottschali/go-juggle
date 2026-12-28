import {
  Alert,
  Anchor,
  Box,
  Button,
  Group,
  Image,
  Loader,
  Menu,
  Modal,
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
  CopyIcon,
  ListHeaderImageIcon,
  PasteIcon,
  SearchIcon,
  SortDescendingIcon,
} from '../icons'
import { useDebouncedValue, useDisclosure } from '@mantine/hooks'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useBackNavigation } from '../hooks/useBackNavigation'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { errorMessage } from '../api/auth'
import { ErrorAlert } from './ErrorAlert'
import { forkList, listQueries, type DiscoverSort } from '../api/lists'
import type { TrickList } from '../api/types'
import { listStats } from '../lib/listStats'
import { listOrderOptions, sortLists, type ListOrder } from '../lib/listSort'
import { useUrlState } from '../lib/urlState'
import { CompletionProgress } from './CompletionProgress'
import { ListShareButton } from './ListShareButton'
import { ShareButton } from './ShareButton'
import { HelpLink } from './HelpLink'
import { FollowButton, ListCard, ListDoneMark, VisibilityMark } from './ListCard'
import { ListIcon } from './ListIcon'
import { ListEntries } from './ListEntries'
import { uuidv7 } from '../lib/uuid'
import { ListForm, NewListModal } from './ListForm'
import { ListHeaderImageModal } from './ListHeaderImageModal'
import { PastePatternsModal } from './PastePatternsModal'
import { EntityPage } from './entity/EntityPage'
import { listModel } from './entity/models'
import { LoginButton } from './LoginButton'
import { StartGuestButton } from './StartGuestButton'
import { TemporaryListView } from './TemporaryListView'
import { FIRST_CARD, TrickSwipeView } from './TrickSwipeView'
import { PropMark } from './PropPicker'
import { LinkifiedText } from './LinkifiedText'
import { temporaryListFromState } from '../lib/temporaryList'
import { legacyResourceHref, listHref, publicProfileHref } from '../lib/routes'
import { accountName, isGoJuggle } from '../lib/accounts'
import { AccountAvatar } from './UserAvatar'
import { dangerColor, neutralColor } from '../colors'
import earlyEgyptianJugglingArt from '../assets/lists/early-egyptian-juggling-art.jpg'
import fourHandedSiteswapsPhoto from '../assets/lists/four-handed-siteswaps.webp'
import { TablePager } from './TablePager'
import { useTranslation, Trans } from 'react-i18next'
import type { ComponentProps, ReactNode } from 'react'
import { noun } from '../lib/noun'
import { lowercaseFirst, failedText } from '../lib/translationText'
import i18next from 'i18next'

/** The images above built-in lists, by list name, with the credit their licence asks for. */
const builtInHeaders: Record<
  string,
  { src: string; title: string; alt: string; credit: string; license: string; source: string }
> = {
  'Library of Juggling': {
    src: earlyEgyptianJugglingArt,
    get title() {
      return i18next.t('lists.earlyEgyptianJuggling')
    },
    get alt() {
      return i18next.t('lists.ancientEgyptianLine')
    },
    get credit() {
      return i18next.t('lists.oxymoronEnglishWikipedia')
    },
    license: 'Public domain',
    source: 'https://commons.wikimedia.org/wiki/File:Early_Egyptian_juggling_art.jpg',
  },
  'Named four-handed siteswaps': {
    src: fourHandedSiteswapsPhoto,
    // The picture's own title and licence on Wikimedia Commons, not UI text.
    title: 'Juggling Clubs Manuel and Christoph Mitasch 11 club passing',
    get alt() {
      return i18next.t('lists.twoJugglersStage')
    },
    credit: 'Cmitasch, cropped',
    license: 'CC BY-SA 3.0',
    source:
      'https://commons.wikimedia.org/wiki/File:Juggling_Clubs_Manuel_and_Christoph_Mitasch_11_club_passing.jpg',
  },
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
            aria-label={t('lists.sortTitle', { title: title.toLowerCase() })}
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

  return (
    <Stack gap="xs" data-tour="builtin-lists">
      <Group justify="space-between" align="flex-end">
        <Text size="sm" fw={500}>
          {t('lists.publicLists')}
        </Text>
        <Group gap="xs" wrap="nowrap">
          <TextInput
            size="xs"
            placeholder={t('lists.searchName')}
            aria-label={t('lists.searchPublicLists')}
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
              { value: 'popular', label: t('lists.popular') },
              { value: 'recent', label: t('lists.newest') },
            ]}
          />
        </Group>
      </Group>
      {query.isLoading ? <Loader /> : null}
      <ErrorAlert
        error={query.error}
        title={failedText('load', lowercaseFirst(t('lists.publicLists')))}
      />
      {query.data && query.data.lists.length === 0 ? (
        <Text size="sm" c="dimmed">
          {debouncedSearch
            ? t('lists.noPublicLists', { debouncedSearch })
            : t('lists.noSharedPublic')}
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
      <TablePager
        total={total}
        page={page}
        onPageChange={(p) => void setPage(p)}
        pageSize={DISCOVER_PAGE_SIZE}
      />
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
          <Title order={4}>{t('common.trickLists')}</Title>
          <HelpLink topic="lists" label={t('lists.whatListOrder')} />
        </Group>
        {loggedIn ? (
          <Button size="xs" leftSection={<AddIcon size={14} />} onClick={() => setCreating(true)}>
            {t('common.newEntity', { entity: noun('list', 1) })}
          </Button>
        ) : (
          <StartGuestButton
            label={t('common.newEntity', { entity: noun('list', 1) })}
            leftSection={<AddIcon size={14} />}
            onStarted={() => setCreating(true)}
          />
        )}
      </Group>
      <NewListModal opened={creating} onClose={() => setCreating(false)} />

      {listsQuery.isLoading ? <Loader /> : null}
      <ErrorAlert error={listsQuery.error} title={failedText('load', noun('list', 2))} />
      {listsQuery.data ? (
        <>
          {loggedIn ? (
            <ListGroup
              title={t('common.noun', { noun: noun('list', 2) })}
              lists={lists.filter((l) => l.owned)}
              empty={
                <Stack gap={2}>
                  <Text size="sm" c="dimmed">
                    {t('common.noEntityYet', {
                      entity: noun('list', 0),
                    })}
                  </Text>
                  <Text size="sm" c="dimmed">
                    {t('lists.createCollectTricks')}
                  </Text>
                </Stack>
              }
              order={order}
              onOrderChange={(o) => void setOrder(o)}
            />
          ) : null}
          <ListGroup title={t('common.saved')} lists={lists.filter((l) => l.following)} />
        </>
      ) : null}
      <PublicLists />
    </Stack>
  )
}

/**
 * Asks before copying someone else's list into a new private list of the
 * user's (it copies every trick), says why one would, and opens the copy.
 */
function ForkModal({
  list,
  opened,
  onClose,
}: {
  list: TrickList
  opened: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const fork = useMutation({
    meta: { startsGuest: true },
    mutationFn: () => forkList(list.id, uuidv7()),
    onSuccess: (copy) => {
      queryClient.invalidateQueries({ queryKey: listQueries.all() })
      onClose()
      navigate(listHref(copy.id))
    },
  })
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t('lists.copyConfirmTitle', { name: list.name })}
    >
      <Stack gap="sm">
        <Text size="sm">{t('lists.copyConfirmBody')}</Text>
        <ErrorAlert error={fork.error} title={failedText('copy', noun('list', 1))} />
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            leftSection={<CopyIcon size={14} />}
            onClick={() => fork.mutate()}
            loading={fork.isPending}
          >
            {t('lists.copyToMine')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

/**
 * An experiment: the list as full-screen trick cards (TrickSwipeView,
 * ?swipe=<card>), opened from ListEntries' "Swipe through". Drop
 * this, its use below and ListEntries' `onSwipe` to remove it.
 */
function SwipeView({
  list,
  ...view
}: { list: TrickList } & Pick<
  ComponentProps<typeof TrickSwipeView>,
  'card' | 'onCardChange' | 'onClose'
>) {
  const entriesQuery = useQuery(listQueries.entries(list.id))
  if (!entriesQuery.data) return null
  return (
    <TrickSwipeView
      title={list.name}
      listId={list.visibility !== 'private' ? list.id : undefined}
      listProp={list.prop}
      entries={entriesQuery.data}
      {...view}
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
        <Trans
          i18nKey={
            !list.builtIn
              ? 'lists.sharedBy'
              : isGoJuggle(list.owner, true)
                ? 'common.builtInto'
                : 'lists.fromThe'
          }
          values={{ name }}
          components={{
            owner: list.ownerProfilePublic ? (
              <Anchor component={Link} to={publicProfileHref(list.owner)} size="xs">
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

function ListDetail({ listId, onDeleted }: { listId: string; onDeleted: () => void }) {
  const { t } = useTranslation()
  const user = useCurrentUser().data
  const loggedIn = Boolean(user)
  const listQuery = useQuery(listQueries.detail(listId))
  const [pasting, { open: openPaste, close: closePaste }] = useDisclosure(false)
  const [editingHeader, { open: openHeader, close: closeHeader }] = useDisclosure()
  const [copying, { open: openCopy, close: closeCopy }] = useDisclosure()
  const [sort, setSort] = useUrlState('listItemSort')
  const [pathView, setPathView] = useUrlState('listPathView')
  const [swipeCard, setSwipeCard] = useUrlState('swipeCard')
  const [search, setSearch] = useUrlState('search')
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
                  {t('common.pastePatterns')}
                </Menu.Item>
                {canSetHeader || listQuery.data?.headerImageUrl ? (
                  <Menu.Item leftSection={<ListHeaderImageIcon size={14} />} onClick={openHeader}>
                    {t('lists.headerImage.title')}
                  </Menu.Item>
                ) : null}
              </>
            )
          : () => (
              <Tooltip label={t('lists.copyListLists')} position="left">
                <Menu.Item leftSection={<CopyIcon size={14} />} onClick={openCopy}>
                  {t('lists.copy')}
                </Menu.Item>
              </Tooltip>
            )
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
                    {t('lists.imageCredit')}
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
          {list.completed ? <ListDoneMark /> : null}
          {list.prop ? <PropMark prop={list.prop} /> : null}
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
            <ShareButton
              size={16}
              content={() => ({
                title: list.name,
                text: t('lists.share.jugglingListName', { name: list.name }),
                url: window.location.origin + listHref(list.id),
              })}
            />
          </Group>
        )
      }
      canEdit={(list) => list.owned}
      canDelete={(list) => list.owned}
      editForm={(list, form) => (
        <ListForm
          key={list.updatedAt}
          initial={list}
          submitLabel={t('common.save')}
          pending={form.pending}
          error={form.error}
          onSubmit={form.submit}
        />
      )}
      renderError={(error) =>
        loggedIn ? (
          <Alert color={dangerColor} title={failedText('load', noun('list', 1))}>
            {errorMessage(error)}
          </Alert>
        ) : (
          <Alert color={neutralColor} title={t('lists.isntPublic')}>
            <Stack gap="xs" align="flex-start">
              <Text size="sm">{t('common.logSee')}</Text>
              <LoginButton />
            </Stack>
          </Alert>
        )
      }
    >
      {(list) => (
        <>
          {list.owned ? null : <ForkModal list={list} opened={copying} onClose={closeCopy} />}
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
                {t('lists.copied')}{' '}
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
            onSwipe={() => void setSwipeCard(FIRST_CARD)}
            search={search}
            onSearchChange={(q) => void setSearch(q)}
          />
          {swipeCard !== null ? (
            <SwipeView
              list={list}
              card={swipeCard}
              onCardChange={(card) => void setSwipeCard(card)}
              onClose={() => void setSwipeCard(null)}
            />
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
 * Trick lists: the user's library (own, saved, and built-in lists),
 * a paginated directory of other users' public lists to save or copy,
 * and a per-list page (/apps/lists/<id>) to add, remove, and drag tricks into
 * order. Only the owner can change a list. Other apps can also show
 * results here as an unsaved, temporary list (?view=temporary).
 */
export default function TrickListsPanel() {
  // A temporary list needs no account: it's never stored.
  const location = useLocation()
  const [view] = useUrlState('listsView')
  const temporary = temporaryListFromState(location.state)
  if (view === 'temporary' && temporary) {
    return <TemporaryListView list={temporary} />
  }
  // Lists can be browsed without an account; only changing them needs one.
  return <ListsOrDetail />
}
