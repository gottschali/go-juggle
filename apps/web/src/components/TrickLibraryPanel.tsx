import {
  ActionIcon,
  Alert,
  Anchor,
  Button,
  Group,
  Loader,
  Menu,
  Stack,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core'
import {
  MergeIcon,
  MoreIcon,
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
import { LibraryOnboarding } from './LibraryOnboarding'
import { ManageTagsModal } from './ManageTagsModal'
import { MergeTricksModal } from './MergeTricksModal'
import { AddButton } from './AddButton'
import { RequireSession } from './RequireSession'
import { OrganizePreview } from './landing/LandingPreviews'
import { SignedOutPitch } from './landing/SignedOutPitch'
import { TrickDetail } from './TrickDetail'
import { TrickGraphModal } from './TrickGraphModal'
import { TrickBatchActions } from './TrickBatchActions'
import { DEFAULT_TRICK_PAGE_SIZE, TrickTable, type TrickTableView } from './TrickTable'
import { useUrlState } from '../lib/urlState'
import { TrickTags } from './TrickTags'
import { dangerColor, warningColor } from '../colors'

/**
 * The library table's view, kept in the URL: every field of TrickTableView
 * as a parameter of its own, so a link to a filtered library stays readable.
 */
function useLibraryView(): [TrickTableView, (change: Partial<TrickTableView>) => void] {
  const [search, setSearch] = useUrlState('search')
  const [regex, setRegex] = useUrlState('regex')
  const [props, setProps] = useUrlState('trickProps')
  const [tagIds, setTagIds] = useUrlState('trickTags')
  const [difficulty, setDifficulty] = useUrlState('trickDifficulty')
  const [pattern, setPattern] = useUrlState('trickPatternFilter')
  // Practice filters contain account-specific criteria and incomplete form values.
  const [practice, setPractice] = useState<NonNullable<TrickTableView['filter']['practice']>>({})
  const [sort, setSort] = useUrlState('sort')
  const [page, setPage] = useUrlState('page')
  const [pageSize, setPageSize] = useUrlState('pageSize', DEFAULT_TRICK_PAGE_SIZE)
  const view: TrickTableView = {
    filter: { search, regex, props, tagIds, difficulty, pattern, practice },
    sort,
    page,
    pageSize,
  }
  const change = ({ filter, sort, page, pageSize }: Partial<TrickTableView>) => {
    if (filter) {
      void setSearch(filter.search)
      void setRegex(filter.regex)
      void setProps(filter.props)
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

function TrickLibrary() {
  const queryClient = useQueryClient()
  const [newTrickName, setNewTrickName] = useState('')
  const [manageTagsOpened, setManageTagsOpened] = useState(false)
  const [importing, setImporting] = useState(false)
  const [graphOpened, setGraphOpened] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [duplicatesOpened, setDuplicatesOpened] = useState(false)
  const [mergingSelected, setMergingSelected] = useState(false)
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
  const tricksQuery = useQuery(trickQueries.list())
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

  const createMutation = useMutation({
    meta: { tourEvent: 'trick-created', showsError: true },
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
          <Title order={4}>Your tricks</Title>
          <HelpLink
            topic="tricks"
            label="What a trick carries: a pattern, links, related tricks, tags and your notes"
          />
        </Group>
        <Menu position="bottom-end" withinPortal>
          <Tooltip label="More actions">
            <Menu.Target>
              <ActionIcon aria-label="More actions">
                <MoreIcon size={16} />
              </ActionIcon>
            </Menu.Target>
          </Tooltip>
          <Menu.Dropdown>
            <Menu.Item
              leftSection={<TrickGraphIcon size={14} />}
              onClick={() => setGraphOpened(true)}
            >
              Graph
            </Menu.Item>
            <Menu.Item leftSection={<UploadIcon size={14} />} onClick={() => setImporting(true)}>
              Import
            </Menu.Item>
            <Menu.Item
              leftSection={<MergeIcon size={14} />}
              onClick={() => setDuplicatesOpened(true)}
            >
              Duplicates
            </Menu.Item>
            <Menu.Item
              leftSection={<SettingsIcon size={14} />}
              onClick={() => setManageTagsOpened(true)}
            >
              Manage tags
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      </Group>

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
          aria-label="Trick name or siteswap"
          placeholder="Trick name or siteswap (e.g. 3 ball cascade, 531)"
          value={newTrickName}
          onChange={(e) => setNewTrickName(e.currentTarget.value)}
          flex={1}
        />
        <AddButton
          label="Add trick"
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
            You already have this pattern:{' '}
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
              ? ` A new trick is saved as ${samePattern.pattern}, the same pattern rotated.`
              : ''}
          </Text>
        </Alert>
      ) : samePattern && samePattern.pattern !== typedSiteswap ? (
        <Text size="xs" c="dimmed" data-testid="same-pattern">
          Saved as {samePattern.pattern}, the same pattern rotated.
        </Text>
      ) : null}
      <ErrorAlert error={createMutation.error} title="Could not add trick" />

      {tricksQuery.isLoading ? (
        <Group gap="xs">
          <Loader />
          <Text size="sm">Loading tricks...</Text>
        </Group>
      ) : null}
      {tricksQuery.error instanceof Error ? (
        <Alert color={dangerColor} title="Unable to load tricks">
          {tricksQuery.error.message}
        </Alert>
      ) : null}

      {tricksQuery.data && tricksQuery.data.length > 0 ? (
        <>
          {mergingSelected ? (
            <MergeTricksModal
              opened
              tricks={(tricksQuery.data ?? []).filter((t) => selectedIds.includes(t.id))}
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
            renderTags={(trick, tags) => <TrickTags trick={trick} assigned={tags} />}
            selection={{
              selectedIds,
              onChange: setSelectedIds,
              actions: (
                <>
                  <TrickBatchActions trickIds={selectedIds} />
                  {selectedIds.length >= 2 ? (
                    <Button
                      size="xs"
                      variant="light"
                      leftSection={<MergeIcon size={14} />}
                      onClick={() => setMergingSelected(true)}
                    >
                      Merge
                    </Button>
                  ) : null}
                </>
              ),
            }}
            onSearch={(search, matching) =>
              emitTourEvent({
                name: 'library-searched',
                data: { search, trickIds: matching.map((t) => t.id) },
              })
            }
          />
        </>
      ) : tricksQuery.data ? (
        <LibraryOnboarding onImport={() => setImporting(true)} />
      ) : null}
    </Stack>
  )
}

function TrickLibraryOrDetail() {
  const { trickId } = useParams()
  const { leave } = useBackNavigation('/apps/tricks')
  const legacy = legacyResourceHref(useLocation().search)
  if (legacy) return <Navigate to={legacy} replace />
  if (trickId) {
    // A trick's page needs no account when the trick is public.
    return <TrickDetail key={trickId} trickId={trickId} onDeleted={leave} />
  }
  return (
    <RequireSession signedOut={<TrickLibraryPitch />}>
      <TrickLibrary />
    </RequireSession>
  )
}

/** The library without an account: what it keeps, and the public lists to browse meanwhile. */
function TrickLibraryPitch() {
  return (
    <SignedOutPitch
      title="Your tricks in one place"
      guest
      actions={
        <Group gap="xs">
          <Button component={Link} to="/apps/lists" variant="light">
            Browse public lists
          </Button>
        </Group>
      }
      preview={<OrganizePreview />}
    >
      The library keeps the tricks you juggle and the ones you are learning: patterns, named tricks,
      links to tutorials, notes and tags. You can already browse the public lists, such as the
      Library of Juggling, without an account.
    </SignedOutPitch>
  )
}

/**
 * The trick library UI: create/delete tricks and assign tags, plus a
 * per-trick page (metadata, links, related tricks, notes, lists, and
 * practice) at /apps/tricks/<id>. The library needs a session (it shows
 * the login form until one exists); a public trick's page does not.
 */
export default function TrickLibraryPanel() {
  return <TrickLibraryOrDetail />
}
