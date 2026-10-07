import { ActionIcon, Alert, Badge, Button, Group, Loader, Popover, Stack, Text, TextInput, Title, Tooltip } from '@mantine/core'
import { AddIcon, RemoveIcon, SettingsIcon, TrickGraphIcon, UploadIcon } from '../icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useBackNavigation } from '../hooks/useBackNavigation'
import { legacyResourceHref, trickHref } from '../lib/routes'
import { fetchLeastRecentlyPracticed } from '../api/practice'
import { assignTag, createTag, fetchTags, removeTag } from '../api/tags'
import { errorMessage } from '../api/auth'
import { createTrick, fetchTricks, trickLabel } from '../api/tricks'
import type { Tag, Trick } from '../api/types'
import { useTrickAutofill } from '../hooks/useTrickAutofill'
import { tagColor } from '../lib/tagColor'
import { uuidv7 } from '../lib/uuid'
import { CreatableSelect } from './CreatableSelect'
import { ImportTricksWizard } from './ImportTricksWizard'
import { ManageTagsModal } from './ManageTagsModal'
import { RequireSession } from './RequireSession'
import { TrickDetail } from './TrickDetail'
import { TrickGraphModal } from './TrickGraphModal'
import { TrickTable } from './TrickTable'

/** A library row's tags: each removable, plus a small add button opening a tag picker that can create tags too. */
function TrickTags({ trick, assigned }: { trick: Trick; assigned: Tag[] }) {
  const queryClient = useQueryClient()
  const [adding, setAdding] = useState(false)
  const allTagsQuery = useQuery({ queryKey: ['tags'], queryFn: fetchTags })

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['trick-tags', trick.id] })
    queryClient.invalidateQueries({ queryKey: ['tag-assignments'] })
    queryClient.invalidateQueries({ queryKey: ['tags'] })
  }

  const assignMutation = useMutation({
    mutationFn: (tagId: string) => assignTag(trick.id, tagId),
    onSuccess: invalidate,
  })
  const removeMutation = useMutation({
    mutationFn: (tagId: string) => removeTag(trick.id, tagId),
    onSuccess: invalidate,
  })
  const createAndAssignMutation = useMutation({
    mutationFn: async (name: string) => {
      const tag = await createTag(uuidv7(), name)
      await assignTag(trick.id, tag.id)
    },
    onSuccess: invalidate,
  })

  const assignedIds = new Set(assigned.map((t) => t.id))
  const available = (allTagsQuery.data ?? []).filter((t: Tag) => !assignedIds.has(t.id))

  return (
    <Group gap={4} wrap="wrap">
      {assigned.map((tag) => (
        <Badge
          key={tag.id}
          size="sm"
          variant="light"
          color={tagColor(tag.id)}
          rightSection={
            <ActionIcon
              size="xs"
              variant="transparent"
              color="gray"
              aria-label={`Remove ${tag.name}`}
              onClick={() => removeMutation.mutate(tag.id)}
            >
              <RemoveIcon size={10} />
            </ActionIcon>
          }
        >
          {tag.name}
        </Badge>
      ))}
      <Popover opened={adding} onChange={setAdding} position="bottom-start" shadow="md" trapFocus>
        <Popover.Target>
          <Tooltip label="Add a tag" disabled={adding}>
            <ActionIcon size="sm" variant="subtle" color="gray" aria-label={`Tag ${trickLabel(trick)}`} onClick={() => setAdding((o) => !o)}>
              <AddIcon size={12} />
            </ActionIcon>
          </Tooltip>
        </Popover.Target>
        <Popover.Dropdown p="xs">
          <CreatableSelect
            placeholder="Tag name"
            size="xs"
            data={available.map((t: Tag) => ({ value: t.id, label: t.name }))}
            value={null}
            onSelect={(tagId) => {
              assignMutation.mutate(tagId)
              setAdding(false)
            }}
            onCreate={(name) => {
              createAndAssignMutation.mutate(name)
              setAdding(false)
            }}
            creating={createAndAssignMutation.isPending}
          />
        </Popover.Dropdown>
      </Popover>
    </Group>
  )
}

function TrickLibrary() {
  const queryClient = useQueryClient()
  const [newTrickName, setNewTrickName] = useState('')
  const [newSiteswap, setNewSiteswap] = useState('')
  const [createError, setCreateError] = useState<string | null>(null)
  const [manageTagsOpened, setManageTagsOpened] = useState(false)
  const [importing, setImporting] = useState(false)
  const [graphOpened, setGraphOpened] = useState(false)
  const navigate = useNavigate()
  useTrickAutofill({ name: newTrickName, siteswap: newSiteswap, setName: setNewTrickName, setSiteswap: setNewSiteswap })

  const tricksQuery = useQuery({ queryKey: ['tricks'], queryFn: fetchTricks })
  // When each trick was last practiced; shares the trick picker's cache.
  const recencyQuery = useQuery({ queryKey: ['tricks-least-recent', 500], queryFn: () => fetchLeastRecentlyPracticed(500) })
  const rows = useMemo(() => {
    const lastPracticed = new Map((recencyQuery.data ?? []).map((s) => [s.trick.id, s.lastPracticedAt]))
    return (tricksQuery.data ?? []).map((trick) => ({ trick, lastPracticedAt: lastPracticed.get(trick.id) ?? null }))
  }, [tricksQuery.data, recencyQuery.data])

  const createMutation = useMutation({
    mutationFn: () =>
      createTrick(uuidv7(), { name: newTrickName.trim() || undefined, siteswap: newSiteswap.trim() || undefined }),
    onSuccess: () => {
      setNewTrickName('')
      setNewSiteswap('')
      setCreateError(null)
      queryClient.invalidateQueries({ queryKey: ['tricks'] })
    },
    onError: async (err) => setCreateError(await errorMessage(err)),
  })

  return (
    <Stack gap="sm">
      <Group justify="space-between">
        <Title order={4}>Your tricks</Title>
        <Group gap="xs">
          <Tooltip label="How your tricks connect: prerequisites, variations, and related tricks">
            <Button size="xs" variant="subtle" leftSection={<TrickGraphIcon size={14} />} onClick={() => setGraphOpened(true)}>
              Graph
            </Button>
          </Tooltip>
          <Tooltip label="Bring in your records from juggling-records.com or The Juggling Edge">
            <Button size="xs" variant="subtle" leftSection={<UploadIcon size={14} />} onClick={() => setImporting(true)}>
              Import
            </Button>
          </Tooltip>
          <Button size="xs" variant="subtle" leftSection={<SettingsIcon size={14} />} onClick={() => setManageTagsOpened(true)}>
            Manage tags
          </Button>
        </Group>
      </Group>

      <ManageTagsModal opened={manageTagsOpened} onClose={() => setManageTagsOpened(false)} />
      <ImportTricksWizard opened={importing} onClose={() => setImporting(false)} />
      <TrickGraphModal
        opened={graphOpened}
        onClose={() => setGraphOpened(false)}
        onPick={(trickId) => {
          setGraphOpened(false)
          navigate(trickHref(trickId))
        }}
      />

      <Group gap="xs" wrap="nowrap">
        <TextInput
          placeholder="Trick name (e.g. 3 ball cascade)"
          value={newTrickName}
          onChange={(e) => setNewTrickName(e.currentTarget.value)}
          flex={2}
        />
        <TextInput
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
      {createError ? (
        <Alert color="red" title="Could not add trick">
          {createError}
        </Alert>
      ) : null}

      {tricksQuery.isLoading ? (
        <Group gap="xs">
          <Loader size="sm" />
          <Text size="sm">Loading tricks...</Text>
        </Group>
      ) : null}
      {tricksQuery.error instanceof Error ? (
        <Alert color="red" title="Unable to load tricks">
          {tricksQuery.error.message}
        </Alert>
      ) : null}

      {tricksQuery.data && tricksQuery.data.length > 0 ? (
        <TrickTable rows={rows} renderTags={(trick, tags) => <TrickTags trick={trick} assigned={tags} />} />
      ) : tricksQuery.data ? (
        <Text size="sm" c="dimmed">
          No tricks yet. Add one above, import your records, or copy one from a list in Trick Lists.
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
    <RequireSession>
      <TrickLibrary />
    </RequireSession>
  )
}

/**
 * The trick library UI: create/delete tricks and assign tags, plus a
 * per-trick page (metadata, links, related tricks, notes, lists, and
 * practice) at /apps/tricks/<id>. The library needs a session (it shows
 * the login form until one exists); a public trick's page does not.
 */
export function TrickLibraryPanel() {
  return <TrickLibraryOrDetail />
}
