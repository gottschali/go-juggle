import {
  ActionIcon,
  Alert,
  Anchor,
  Button,
  Group,
  Loader,
  Menu,
  Stack,
  Tabs,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core'
import {
  MergeIcon,
  MoreIcon,
  ArchiveIcon,
  SettingsIcon,
  TrickGraphIcon,
  UploadIcon,
  WarningIcon,
} from '../icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useBackNavigation } from '../hooks/useBackNavigation'
import { legacyResourceHref, trickHref } from '../lib/routes'
import { ErrorAlert } from './ErrorAlert'
import {
  ALL_TRICKS_LIMIT,
  createTrick,
  trickFieldsFromName,
  trickLabel,
  trickQueries,
} from '../api/tricks'
import { useDetectedSiteswap } from '../hooks/useDetectedSiteswap'
import { emitTourEvent } from '../lib/tour'
import { uuidv7 } from '../lib/uuid'
import { DuplicateTricksModal } from './DuplicateTricksModal'
import { ImportTricksWizard } from './ImportTricksWizard'
import { HelpLink } from './HelpLink'
import { CommunityCatalogPanel } from './CommunityCatalogPanel'
import { TrickArchiveModal } from './TrickArchiveModal'
import { LibraryOnboarding } from './LibraryOnboarding'
import { ManageTagsModal } from './ManageTagsModal'
import { MergeTricksModal } from './MergeTricksModal'
import { AddButton } from './AddButton'
import { SignedOutNote } from './SignedOutNote'
import { TrickDetail } from './TrickDetail'
import { TrickGraphModal } from './TrickGraphModal'
import { TrickBatchActions } from './TrickBatchActions'
import { TrickSwipeView } from './TrickSwipeView'
import type { Trick } from '../api/types'
import { TrickTable, type TrickTableView } from './TrickTable'
import { DEFAULT_TABLE_PAGE_SIZE, serverPageSize } from '../lib/paging'
import { useUrlState } from '../lib/urlState'
import { useMyProps } from '../hooks/useMyProps'
import { propKinds as allPropKinds, type PropKind } from '../lib/props'
import { dangerColor, warningColor } from '../colors'
import { useTranslation } from 'react-i18next'
import { noun } from '../lib/noun'
import { loadingText, failedText } from '../lib/translationText'

/** Props in the filter's order. */
const orderedKinds = (kinds: readonly PropKind[]) => allPropKinds.filter((k) => kinds.includes(k))

/**
 * The library table's view, kept in the URL: every field of TrickTableView
 * as a parameter of its own, so a link to a filtered library stays readable.
 */
function useLibraryView(): [TrickTableView, (change: Partial<TrickTableView>) => void] {
  const [search, setSearch] = useUrlState('search')
  const [regex, setRegex] = useUrlState('regex')
  const [props, setProps] = useUrlState('trickProps')
  const [givenPropKinds, setPropKinds] = useUrlState('trickPropKinds')
  const mine = useMyProps()
  const propKinds = givenPropKinds ?? orderedKinds(mine)
  const [tagIds, setTagIds] = useUrlState('trickTags')
  const [difficulty, setDifficulty] = useUrlState('trickDifficulty')
  const [pattern, setPattern] = useUrlState('trickPatternFilter')
  // Practice filters contain account-specific criteria and incomplete form values.
  const [practice, setPractice] = useState<NonNullable<TrickTableView['filter']['practice']>>({})
  const [sort, setSort] = useUrlState('sort')
  const [page, setPage] = useUrlState('page')
  const [pageSize, setPageSize] = useUrlState('pageSize', DEFAULT_TABLE_PAGE_SIZE)
  const view: TrickTableView = {
    filter: { search, regex, props, propKinds, tagIds, difficulty, pattern, practice },
    sort,
    page,
    pageSize,
  }
  const change = ({ filter, sort, page, pageSize }: Partial<TrickTableView>) => {
    if (filter) {
      void setSearch(filter.search)
      void setRegex(filter.regex)
      void setProps(filter.props)
      // The juggler's own props stay out of the URL, as the default.
      const own = filter.propKinds.join() === orderedKinds(mine).join()
      void setPropKinds(own ? null : filter.propKinds)
      void setTagIds(filter.tagIds)
      void setDifficulty(filter.difficulty)
      void setPattern(filter.pattern)
      setPractice(filter.practice ?? {})
    }
    if (sort)
      void setSort({ columnAccessor: String(sort.columnAccessor), direction: sort.direction })
    if (page !== undefined) void setPage(page)
    if (pageSize !== undefined) void setPageSize(pageSize)
  }
  return [view, change]
}

function TrickLibrary({ onBrowse }: { onBrowse: () => void }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [newTrickName, setNewTrickName] = useState('')
  const [manageTagsOpened, setManageTagsOpened] = useState(false)
  const [importing, setImporting] = useState(false)
  const [graphOpened, setGraphOpened] = useState(false)
  const [archiveOpened, setArchiveOpened] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [duplicatesOpened, setDuplicatesOpened] = useState(false)
  const [mergingSelected, setMergingSelected] = useState(false)
  // The tricks being swiped through (TrickSwipeView), as the table showed them.
  const [swiping, setSwiping] = useState<Trick[] | null>(null)
  const navigate = useNavigate()
  const [view, changeView] = useLibraryView()
  // A name that is itself a siteswap ("531") is saved as one, so it is checked as it is typed.
  const detected = useDetectedSiteswap(newTrickName)
  const typedSiteswap = detected.info ? newTrickName.trim() : ''
  // The user's tricks of the typed pattern, rotations included, and the
  // rotation it will be stored as.
  const samePatternQuery = useQuery({
    ...trickQueries.samePattern(typedSiteswap),
    enabled: typedSiteswap !== '',
  })
  const samePattern = typedSiteswap !== '' ? samePatternQuery.data : undefined
  const tricksQuery = useQuery(trickQueries.library())
  // When each trick was last practiced; shares the trick picker's cache.
  const recencyQuery = useQuery(trickQueries.leastRecent(ALL_TRICKS_LIMIT))
  const rows = useMemo(() => {
    const lastPracticed = new Map(
      (recencyQuery.data ?? []).map((s) => [s.trick.id, s.lastPracticedAt]),
    )
    return (tricksQuery.data ?? []).map((trick) => ({
      trick,
      lastPracticedAt: lastPracticed.get(trick.id) ?? null,
    }))
  }, [tricksQuery.data, recencyQuery.data])

  const mergeSelection = (tricksQuery.data ?? []).filter(
    (t) => t.owned && selectedIds.includes(t.id),
  )
  const canMergeSelection =
    mergeSelection.length >= 2 && mergeSelection.length === selectedIds.length

  const createMutation = useMutation({
    meta: { tourEvent: 'trick-created', showsError: true, startsGuest: true },
    mutationFn: async () => createTrick(uuidv7(), await trickFieldsFromName(newTrickName.trim())),
    onSuccess: (trick) => {
      setNewTrickName('')
      queryClient.invalidateQueries({ queryKey: trickQueries.all() })
      // A new trick is mostly a name: open it to fill in the rest.
      navigate(trickHref(trick.id))
    },
  })

  return (
    <Stack gap="sm">
      <Group justify="space-between">
        <Group gap={4}>
          <Title order={4}>{t('common.noun', { noun: noun('trick', 2) })}</Title>
          <HelpLink topic="tricks" label={t('tricks.library.whatTrickCarries')} />
        </Group>
        <Menu position="bottom-end" withinPortal>
          <Tooltip label={t('common.moreActions')}>
            <Menu.Target>
              <ActionIcon aria-label={t('common.moreActions')}>
                <MoreIcon size={16} />
              </ActionIcon>
            </Menu.Target>
          </Tooltip>
          <Menu.Dropdown>
            <Menu.Item
              leftSection={<TrickGraphIcon size={14} />}
              onClick={() => setGraphOpened(true)}
            >
              {t('common.graph')}
            </Menu.Item>
            <Menu.Item leftSection={<UploadIcon size={14} />} onClick={() => setImporting(true)}>
              {t('common.import')}
            </Menu.Item>
            <Menu.Item
              leftSection={<MergeIcon size={14} />}
              onClick={() => setDuplicatesOpened(true)}
            >
              {t('tricks.library.duplicates')}
            </Menu.Item>
            <Menu.Item
              leftSection={<SettingsIcon size={14} />}
              onClick={() => setManageTagsOpened(true)}
            >
              {t('tricks.manageTags.title')}
            </Menu.Item>
            <Menu.Item
              leftSection={<ArchiveIcon size={14} />}
              onClick={() => setArchiveOpened(true)}
            >
              {t('tricks.library.viewArchive')}
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      </Group>
      <SignedOutNote />

      {archiveOpened && <TrickArchiveModal onClose={() => setArchiveOpened(false)} />}
      <ManageTagsModal opened={manageTagsOpened} onClose={() => setManageTagsOpened(false)} />
      <ImportTricksWizard opened={importing} onClose={() => setImporting(false)} />
      <DuplicateTricksModal opened={duplicatesOpened} onClose={() => setDuplicatesOpened(false)} />
      <TrickGraphModal
        opened={graphOpened}
        onClose={() => setGraphOpened(false)}
        onPick={(trickId) => {
          setGraphOpened(false)
          navigate(trickHref(trickId))
        }}
      />

      {tricksQuery.data?.length === 0 && (
        <LibraryOnboarding onImport={() => setImporting(true)} onBrowse={onBrowse} />
      )}

      <Group
        component="form"
        gap="xs"
        wrap="nowrap"
        data-tour="new-trick"
        onSubmit={(e) => {
          e.preventDefault()
          if (newTrickName.trim()) createMutation.mutate()
        }}
      >
        <TextInput
          aria-label={t('tricks.library.nameSiteswap')}
          placeholder={t('tricks.library.nameSiteswapE')}
          value={newTrickName}
          onChange={(e) => setNewTrickName(e.currentTarget.value)}
          flex={1}
        />
        <AddButton
          label={t('common.addEntity', { entity: noun('trick', 1) })}
          disabled={!newTrickName.trim()}
          loading={createMutation.isPending}
        />
      </Group>
      {samePattern && samePattern.tricks.length > 0 ? (
        <Alert
          color={warningColor}
          p="xs"
          icon={<WarningIcon size={16} />}
          data-testid="same-pattern"
        >
          <Text size="sm">
            {t('tricks.library.alreadyPattern')}{' '}
            {samePattern.tricks.map((t, i) => (
              <span key={t.id}>
                {i > 0 ? ', ' : ''}
                <Anchor component={Link} to={trickHref(t.id)} size="sm">
                  {trickLabel(t)}
                </Anchor>
                {t.name && t.siteswap ? ` (${t.siteswap})` : ''}
              </span>
            ))}
            .
            {samePattern.pattern !== typedSiteswap
              ? t('tricks.library.newTrickSaved', { pattern: samePattern.pattern })
              : ''}
          </Text>
        </Alert>
      ) : samePattern && samePattern.pattern !== typedSiteswap ? (
        <Text size="xs" c="dimmed" data-testid="same-pattern">
          {t('tricks.library.savedPatternRotated', { pattern: samePattern.pattern })}
        </Text>
      ) : null}
      <ErrorAlert error={createMutation.error} title={failedText('add', t('tricks.theTrick'))} />

      {tricksQuery.isLoading ? (
        <Group gap="xs">
          <Loader />
          <Text size="sm">{loadingText(noun('trick', 2))}</Text>
        </Group>
      ) : null}
      {tricksQuery.error instanceof Error ? (
        <Alert color={dangerColor} title={failedText('load', noun('trick', 2))}>
          {tricksQuery.error.message}
        </Alert>
      ) : null}

      {tricksQuery.data && tricksQuery.data.length > 0 ? (
        <>
          {swiping ? (
            <TrickSwipeView
              title={t('tricks.myLibrary')}
              entries={swiping.map((trick) => ({ trick }))}
              onClose={() => setSwiping(null)}
            />
          ) : null}
          {mergingSelected && canMergeSelection ? (
            <MergeTricksModal
              opened
              tricks={mergeSelection}
              onClose={() => setMergingSelected(false)}
              onMerged={(trick) => setSelectedIds([trick.id])}
            />
          ) : null}
          <TrickTable
            practiceFilters
            // Filters, sort and page are in the address: back from a trick
            // returns to them, and a tag's link (libraryHref) opens the table
            // filtered to it.
            view={view}
            onViewChange={changeView}
            rows={rows}
            selection={{
              selectedIds,
              onChange: setSelectedIds,
              actions: (
                <>
                  <TrickBatchActions trickIds={selectedIds} />
                  {canMergeSelection ? (
                    <Button
                      size="xs"
                      variant="light"
                      leftSection={<MergeIcon size={14} />}
                      onClick={() => setMergingSelected(true)}
                    >
                      {t('tricks.merge')}
                    </Button>
                  ) : null}
                </>
              ),
            }}
            onSwipe={setSwiping}
            onSearch={(search, matching) =>
              emitTourEvent({
                name: 'library-searched',
                data: { search, trickIds: matching.map((t) => t.id) },
              })
            }
          />
        </>
      ) : null}
    </Stack>
  )
}

function TrickLibraryOrDetail() {
  const { trickId } = useParams()
  const [fromList] = useUrlState('trickFromList')
  const [shownProp] = useUrlState('trickShownProp')
  const { leave } = useBackNavigation('/apps/tricks')
  const legacy = legacyResourceHref(useLocation().search)
  if (legacy) return <Navigate to={legacy} replace />
  if (trickId) {
    // A trick's page needs no account when the trick is public.
    return (
      <TrickDetail
        key={`${trickId}:${fromList}:${shownProp}`}
        trickId={trickId}
        listId={fromList || undefined}
        listProp={shownProp ?? undefined}
        onDeleted={leave}
      />
    )
  }
  return <TrickLibraryTabs />
}

function TrickLibraryTabs() {
  const { t } = useTranslation()
  const [tab, setTab] = useUrlState('trickLibraryTab')
  const [q, setSearch] = useUrlState('search')
  const [page, setPage] = useUrlState('page')
  const [pageSize, setPageSize] = useUrlState('pageSize')
  const [props, setProps] = useUrlState('trickProps')
  const [difficulty, setDifficulty] = useUrlState('trickDifficulty')
  const [sort, setSort] = useUrlState('communitySort')
  // The tabs share the sort's key, and sort by different columns.
  const browse = () => {
    void setPage(null)
    void setSort(null)
    void setTab('community')
  }
  return (
    <Tabs
      value={tab}
      onChange={(value) => {
        void setPage(null)
        void setSort(null)
        void setTab(value === 'community' ? 'community' : 'library')
      }}
      keepMounted={false}
    >
      <Tabs.List>
        <Tabs.Tab value="library">{t('tricks.myLibrary')}</Tabs.Tab>
        <Tabs.Tab value="community">{t('tricks.community')}</Tabs.Tab>
      </Tabs.List>
      <Tabs.Panel value="library" pt="md">
        <TrickLibrary onBrowse={browse} />
      </Tabs.Panel>
      <Tabs.Panel value="community" pt="md">
        <CommunityCatalogPanel
          help={<HelpLink topic="tricks" label={t('tricks.library.communityTricks')} />}
          // The library's tab, whose size is kept, can show all.
          filters={{ q, page, pageSize: serverPageSize(pageSize), props, difficulty, sort }}
          onChange={(change) => {
            if (change.q !== undefined) void setSearch(change.q)
            if (change.sort !== undefined) void setSort(change.sort)
            if (change.props !== undefined) void setProps(change.props)
            if (change.difficulty !== undefined) void setDifficulty(change.difficulty)
            if (change.pageSize !== undefined) void setPageSize(change.pageSize)
            void setPage(change.page ?? null)
          }}
        />
      </Tabs.Panel>
    </Tabs>
  )
}

/**
 * The trick library UI: create/delete tricks and assign tags, plus a
 * per-trick page (metadata, links, related tricks, notes, lists, and
 * practice) at /apps/tricks/<id>. Neither needs an account: signed out,
 * the library is empty until the first trick added starts a guest, and a
 * public trick's page shows as it is.
 */
export default function TrickLibraryPanel() {
  return <TrickLibraryOrDetail />
}
