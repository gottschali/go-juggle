import {
  Alert,
  Anchor,
  Button,
  Group,
  Loader,
  Stack,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { MergeIcon, SettingsIcon, TrickGraphIcon, UploadIcon, WarningIcon } from '../icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom'
import { useBackNavigation } from '../hooks/useBackNavigation'
import { legacyResourceHref, trickHref } from '../lib/routes'
import { errorMessage } from '../api/auth'
import { ALL_TRICKS_LIMIT, createTrick, trickLabel, trickQueries } from '../api/tricks'
import { useTrickAutofill } from '../hooks/useTrickAutofill'
import { emitTourEvent } from '../lib/tour'
import { uuidv7 } from '../lib/uuid'
import { DuplicateTricksModal } from './DuplicateTricksModal'
import { ImportTricksWizard } from './ImportTricksWizard'
import { HelpLink } from './HelpLink'
import { ManageTagsModal } from './ManageTagsModal'
import { MergeTricksModal } from './MergeTricksModal'
import { RequireSession } from './RequireSession'
import { OrganizePreview } from './landing/LandingPreviews'
import { SignedOutPitch } from './landing/SignedOutPitch'
import { TrickDetail } from './TrickDetail'
import { TrickGraphModal } from './TrickGraphModal'
import { TrickBatchActions } from './TrickBatchActions'
import { TrickTable } from './TrickTable'
import { TrickTags } from './TrickTags'
import { dangerColor, neutralColor, warningColor } from '../colors'

function TrickLibrary() {
  const queryClient = useQueryClient()
  const [newTrickName, setNewTrickName] = useState('')
  const [newSiteswap, setNewSiteswap] = useState('')
  const [createError, setCreateError] = useState<string | null>(null)
  const [manageTagsOpened, setManageTagsOpened] = useState(false)
  const [importing, setImporting] = useState(false)
  const [graphOpened, setGraphOpened] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [duplicatesOpened, setDuplicatesOpened] = useState(false)
  const [mergingSelected, setMergingSelected] = useState(false)
  const navigate = useNavigate()
  const tagParam = useSearchParams()[0].get('tag')
  const [typedSiteswap] = useDebouncedValue(newSiteswap.trim(), 350)
  // The user's tricks of the typed pattern, rotations included, and the
  // rotation it will be stored as.
  const samePatternQuery = useQuery({
    ...trickQueries.samePattern(typedSiteswap),
    enabled: typedSiteswap !== '',
  })
  const samePattern =
    typedSiteswap !== '' && typedSiteswap === newSiteswap.trim() ? samePatternQuery.data : undefined
  useTrickAutofill({
    name: newTrickName,
    siteswap: newSiteswap,
    setName: setNewTrickName,
    setSiteswap: setNewSiteswap,
  })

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
    meta: { tourEvent: 'trick-created' },
    mutationFn: () =>
      createTrick(uuidv7(), {
        name: newTrickName.trim() || undefined,
        siteswap: newSiteswap.trim() || undefined,
      }),
    onSuccess: (trick) => {
      setNewTrickName('')
      setNewSiteswap('')
      setCreateError(null)
      queryClient.invalidateQueries({ queryKey: trickQueries.all() })
      // A new trick is mostly a name: open it to fill in the rest.
      navigate(trickHref(trick.id))
    },
    onError: async (err) => setCreateError(await errorMessage(err)),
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
        <Group gap="xs">
          <Tooltip label="How your tricks connect: prerequisites, variations, and related tricks">
            <Button
              size="xs"
              variant="subtle"
              leftSection={<TrickGraphIcon size={14} />}
              onClick={() => setGraphOpened(true)}
            >
              Graph
            </Button>
          </Tooltip>
          <Tooltip label="Bring in your records from juggling-records.com or The Juggling Edge">
            <Button
              size="xs"
              variant="subtle"
              leftSection={<UploadIcon size={14} />}
              onClick={() => setImporting(true)}
            >
              Import
            </Button>
          </Tooltip>
          <Tooltip label="Your tricks whose siteswaps are rotations of each other, to merge">
            <Button
              size="xs"
              variant="subtle"
              leftSection={<MergeIcon size={14} />}
              onClick={() => setDuplicatesOpened(true)}
            >
              Duplicates
            </Button>
          </Tooltip>
          <Button
            size="xs"
            variant="subtle"
            leftSection={<SettingsIcon size={14} />}
            onClick={() => setManageTagsOpened(true)}
          >
            Manage tags
          </Button>
        </Group>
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

      <Group gap="xs" wrap="nowrap" data-tour="new-trick">
        <TextInput
          aria-label="Trick name"
          placeholder="Trick name (e.g. 3 ball cascade)"
          value={newTrickName}
          onChange={(e) => setNewTrickName(e.currentTarget.value)}
          flex={2}
        />
        <TextInput
          aria-label="Siteswap"
          placeholder="Siteswap (optional)"
          value={newSiteswap}
          onChange={(e) => setNewSiteswap(e.currentTarget.value)}
          flex={1}
        />
        <Button
          onClick={() => createMutation.mutate()}
          disabled={!newTrickName.trim() && !newSiteswap.trim()}
          loading={createMutation.isPending}
        >
          Add trick
        </Button>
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
            {samePattern.pattern !== newSiteswap.trim()
              ? ` A new trick is saved as ${samePattern.pattern}, the same pattern rotated.`
              : ''}
          </Text>
        </Alert>
      ) : samePattern && samePattern.pattern !== newSiteswap.trim() ? (
        <Text size="xs" c="dimmed" data-testid="same-pattern">
          Saved as {samePattern.pattern}, the same pattern rotated.
        </Text>
      ) : null}
      {createError ? (
        <Alert color={dangerColor} title="Could not add trick">
          {createError}
        </Alert>
      ) : null}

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
          {selectedIds.length > 0 ? (
            <Group gap="xs" data-testid="batch-actions">
              <Text size="sm">
                {selectedIds.length} {selectedIds.length === 1 ? 'trick' : 'tricks'} selected:
              </Text>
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
              <Button
                size="xs"
                variant="subtle"
                color={neutralColor}
                onClick={() => setSelectedIds([])}
              >
                Clear selection
              </Button>
            </Group>
          ) : null}
          {mergingSelected ? (
            <MergeTricksModal
              opened
              tricks={(tricksQuery.data ?? []).filter((t) => selectedIds.includes(t.id))}
              onClose={() => setMergingSelected(false)}
              onMerged={(trick) => setSelectedIds([trick.id])}
            />
          ) : null}
          <TrickTable
            // A tag's link (libraryHref) opens the table filtered to it; a
            // different tag starts the filters afresh.
            key={tagParam ?? ''}
            initialFilter={tagParam ? { tagIds: [tagParam] } : undefined}
            rows={rows}
            renderTags={(trick, tags) => <TrickTags trick={trick} assigned={tags} />}
            selection={{ selectedIds, onChange: setSelectedIds }}
            onSearch={(search, matching) =>
              emitTourEvent({
                name: 'library-searched',
                data: { search, trickIds: matching.map((t) => t.id) },
              })
            }
          />
        </>
      ) : tricksQuery.data ? (
        <Text size="sm" c="dimmed">
          No tricks yet. Add one above, import your records, or fork one from a list in Trick Lists.
        </Text>
      ) : null}
    </Stack>
  )
}

function TrickLibraryOrDetail() {
  const { trickId } = useParams()
  const { back, leave } = useBackNavigation('/apps/tricks')
  const legacy = legacyResourceHref(useLocation().search)
  if (legacy) return <Navigate to={legacy} replace />
  if (trickId) {
    // A trick's page needs no account when the trick is public.
    return <TrickDetail key={trickId} trickId={trickId} onBack={back} onDeleted={leave} />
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
