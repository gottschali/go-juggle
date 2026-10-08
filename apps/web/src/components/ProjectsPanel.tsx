import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Button,
  Card,
  Group,
  Loader,
  Modal,
  MultiSelect,
  Progress,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core'
import { AddIcon, BackIcon, CompletedIcon, DeleteIcon, EditIcon, PublicIcon, RemoveIcon, SortDescendingIcon } from '../icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router-dom'
import { useBackNavigation } from '../hooks/useBackNavigation'
import { legacyResourceHref } from '../lib/routes'
import { errorMessage } from '../api/auth'
import { fetchGoals } from '../api/goals'
import {
  addGoalToProject,
  createProject,
  deleteProject,
  fetchProject,
  fetchProjects,
  removeGoalFromProject,
  updateProject,
} from '../api/projects'
import type { Goal, Project } from '../api/types'
import { formatMetricValue } from '../lib/duration'
import { goalLabel, goalOrderOptions, goalSummary, sortGoals, type GoalOrder } from '../lib/goals'
import { projectOrderOptions, sortProjects, type ProjectOrder } from '../lib/projectSort'
import { isSingleGrapheme } from '../lib/text'
import { uuidv7 } from '../lib/uuid'
import { ProjectProgress } from './ProjectProgress'
import { PrivateBadge } from './PrivateBadge'
import { RequireSession } from './RequireSession'
import { ShareButton } from './ShareButton'
import { trickHref, projectHref } from '../lib/routes'
import { achievedColor, dangerColor, neutralColor, partialColor, sharedColor } from '../colors'


/** Refreshes everything that shows projects or goals' project membership. */
function useInvalidateProjects() {
  const queryClient = useQueryClient()
  return () => {
    queryClient.invalidateQueries({ queryKey: ['projects'] })
    queryClient.invalidateQueries({ queryKey: ['project'] })
  }
}

/** Name, description, and (for a new project) its starting goals. */
export function ProjectForm({
  initial,
  initialGoalIds = [],
  withGoals,
  submitLabel,
  onDone,
}: {
  initial?: Project
  initialGoalIds?: string[]
  withGoals: boolean
  submitLabel: string
  onDone: (project: Project) => void
}) {
  const goalsQuery = useQuery({ queryKey: ['goals'], queryFn: fetchGoals, enabled: withGoals })
  const invalidate = useInvalidateProjects()
  const [name, setName] = useState(initial?.name ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [goalIds, setGoalIds] = useState<string[]>(initialGoalIds)
  const [visibility, setVisibility] = useState<Project['visibility']>(initial?.visibility ?? 'private')
  const [icon, setIcon] = useState(initial?.icon ?? '')
  const [error, setError] = useState<string | null>(null)
  const iconProblem = icon.trim() !== '' && !isSingleGrapheme(icon.trim()) ? 'One emoji or character' : null

  const save = useMutation({
    mutationFn: () =>
      initial
        ? updateProject(initial.id, { name: name.trim(), description: description.trim(), visibility, icon: icon.trim() })
        : createProject({
            id: uuidv7(),
            name: name.trim(),
            description: description.trim() || undefined,
            goalIds,
            visibility,
            icon: icon.trim() || undefined,
          }),
    onSuccess: (project) => {
      invalidate()
      onDone(project)
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  return (
    <Stack gap="xs">
      <Group gap="xs" align="flex-start" wrap="nowrap">
        <TextInput
          label="Icon"
          description="Optional"
          placeholder="🎯"
          value={icon}
          onChange={(e) => setIcon(e.currentTarget.value)}
          error={iconProblem}
          w={90}
          styles={{ input: { textAlign: 'center', fontSize: 18 } }}
        />
        <TextInput
          label="Name"
          description="What the goals add up to"
          required
          value={name}
          onChange={(e) => setName(e.currentTarget.value)}
          data-autofocus
          flex={1}
        />
      </Group>
      <Textarea label="Description" autosize minRows={2} value={description} onChange={(e) => setDescription(e.currentTarget.value)} />
      <Stack gap={4}>
        <Text size="sm" fw={500}>
          Visibility
        </Text>
        <SegmentedControl
          size="xs"
          value={visibility}
          onChange={(v) => setVisibility(v as Project['visibility'])}
          data={[
            { value: 'private', label: 'Private' },
            { value: 'shared', label: 'Shared by link' },
          ]}
          w={260}
        />
        <Text size="xs" c="dimmed">
          {visibility === 'shared'
            ? "Anyone with the project's link can see it and how far along its goals are, but nothing else of yours."
            : 'Only you can see this project.'}
        </Text>
      </Stack>
      {withGoals ? (
        <MultiSelect
          label="Goals"
          description="Optional, goals can be added later. Set goals on a trick's page."
          placeholder={goalIds.length === 0 ? 'Pick goals' : undefined}
          data={(goalsQuery.data ?? []).map((g) => ({ value: g.id, label: goalLabel(g) }))}
          value={goalIds}
          onChange={setGoalIds}
          searchable
          nothingFoundMessage={goalsQuery.data?.length === 0 ? 'No goals yet' : 'No matching goal'}
        />
      ) : null}
      {error ? (
        <Alert color={dangerColor} title="Could not save project">
          {error}
        </Alert>
      ) : null}
      <Group justify="flex-end">
        <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!name.trim() || iconProblem !== null}>
          {submitLabel}
        </Button>
      </Group>
    </Stack>
  )
}

function ProjectCard({ project }: { project: Project }) {
  return (
    <Card withBorder padding="sm" component={Link} to={projectHref(project.id)} style={{ textDecoration: 'none' }}>
      <Stack gap={6}>
        <Group justify="space-between" wrap="nowrap">
          <Group gap={6} wrap="nowrap" miw={0}>
            {project.visibility === 'shared' ? (
              <Tooltip label="Shared: anyone with the link can see it">
                <PublicIcon size={14} aria-label="Shared" />
              </Tooltip>
            ) : null}
            {project.icon ? <Text aria-hidden>{project.icon}</Text> : null}
            <Text fw={500} truncate>
              {project.name}
            </Text>
          </Group>
          {project.completed ? (
            <Badge color={achievedColor} leftSection={<CompletedIcon size={12} />}>
              Done
            </Badge>
          ) : (
            <Text size="xs" c="dimmed" style={{ whiteSpace: 'nowrap' }}>
              {goalCount(project)}
            </Text>
          )}
        </Group>
        {project.description ? (
          <Text size="xs" c="dimmed" lineClamp={2}>
            {project.description}
          </Text>
        ) : null}
        <ProjectProgress total={project.totalCompletion} relative={project.relativeCompletion} size="sm" />
      </Stack>
    </Card>
  )
}

/** "2/5 goals", or "No goals yet" for an empty project. */
function goalCount(project: Project): string {
  if (project.goals.length === 0) return 'No goals yet'
  return `${project.goals.filter((g) => g.achieved).length}/${project.goals.length} goals`
}

/** The user's projects as cards, in progress first unless order says otherwise. */
export function ProjectGrid({ projects, order = 'progress' }: { projects: Project[]; order?: ProjectOrder }) {
  const sorted = sortProjects(projects, order)
  return (
    <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing="xs">
      {sorted.map((p) => (
        <ProjectCard key={p.id} project={p} />
      ))}
    </SimpleGrid>
  )
}

function ProjectsOverview() {
  const [creating, setCreating] = useState(false)
  const [order, setOrder] = useState<ProjectOrder>('progress')
  const projectsQuery = useQuery({ queryKey: ['projects'], queryFn: fetchProjects })
  const projects = projectsQuery.data ?? []

  return (
    <Stack gap="md">
      <Group justify="space-between">
        <Title order={4}>Projects</Title>
        <Group gap="xs">
          <Select
            size="xs"
            aria-label="Sort projects"
            leftSection={<SortDescendingIcon size={14} />}
            data={projectOrderOptions}
            value={order}
            onChange={(v) => v && setOrder(v as ProjectOrder)}
            allowDeselect={false}
            w={170}
          />
          <Button size="xs" leftSection={<AddIcon size={14} />} onClick={() => setCreating(true)}>
            New project
          </Button>
        </Group>
      </Group>
      <Modal opened={creating} onClose={() => setCreating(false)} title="New project">
        <ProjectForm withGoals submitLabel="Create project" onDone={() => setCreating(false)} />
      </Modal>
      {projectsQuery.isLoading ? <Loader size="sm" /> : null}
      {projectsQuery.error ? (
        <Alert color={dangerColor} title="Unable to load projects">
          {(projectsQuery.error as Error).message}
        </Alert>
      ) : null}
      {projectsQuery.data && projects.length === 0 ? (
        <Text size="sm" c="dimmed">
          No projects yet. A project groups goals, like 100 catches each of 753 and 744, and is done once all of them are.
        </Text>
      ) : null}
      <ProjectGrid projects={projects} order={order} />
    </Stack>
  )
}

function ProjectGoalRow({ project, goal }: { project: Project; goal: Goal }) {
  const invalidate = useInvalidateProjects()
  const remove = useMutation({ mutationFn: () => removeGoalFromProject(project.id, goal.id), onSuccess: invalidate })
  return (
    <Stack gap={2}>
      <Group justify="space-between" wrap="nowrap">
        <Group gap="xs" wrap="nowrap" miw={0}>
          {project.owned ? (
            <Anchor component={Link} to={trickHref(goal.trickId)} size="sm" truncate>
              {goal.trick.name ?? goal.trick.siteswap ?? 'Trick'}
            </Anchor>
          ) : (
            <Text size="sm" fw={500} truncate>
              {goal.trick.name ?? goal.trick.siteswap ?? 'Trick'}
            </Text>
          )}
          <Text size="sm" c="dimmed" truncate>
            {goalSummary(goal)}
            {goal.current != null ? ` (now ${formatMetricValue(goal.metric, goal.current, goal.stat === 'mean' ? 1 : 0)})` : ''}
          </Text>
        </Group>
        <Group gap={4} wrap="nowrap">
          {goal.achieved ? (
            <Badge color={achievedColor} variant="light">
              Achieved
            </Badge>
          ) : (
            <Text size="xs" c="dimmed">
              {Math.round(goal.progress * 100)}%
            </Text>
          )}
          {project.owned ? (
          <Tooltip label="Remove from project (the goal stays)">
            <ActionIcon
              size="sm"
              variant="subtle"
              color={neutralColor}
              aria-label={`Remove ${goalLabel(goal)} from project`}
              onClick={() => remove.mutate()}
              loading={remove.isPending}
            >
              <RemoveIcon size={14} />
            </ActionIcon>
          </Tooltip>
          ) : null}
        </Group>
      </Group>
      <Progress value={goal.progress * 100} size="xs" color={goal.achieved ? achievedColor : partialColor} />
    </Stack>
  )
}

function AddGoalPicker({ project }: { project: Project }) {
  const goalsQuery = useQuery({ queryKey: ['goals'], queryFn: fetchGoals })
  const invalidate = useInvalidateProjects()
  const add = useMutation({ mutationFn: (goalId: string) => addGoalToProject(project.id, goalId), onSuccess: invalidate })
  const inProject = new Set(project.goals.map((g) => g.id))
  const options = (goalsQuery.data ?? []).filter((g) => !inProject.has(g.id)).map((g) => ({ value: g.id, label: goalLabel(g) }))
  return (
    <Select
      size="sm"
      placeholder={
        goalsQuery.data?.length === 0
          ? "No goals yet: set one on a trick's page"
          : options.length === 0
            ? 'All your goals are in this project'
            : 'Add a goal...'
      }
      data={options}
      value={null}
      onChange={(id) => id && add.mutate(id)}
      searchable
      disabled={options.length === 0}
    />
  )
}

function ProjectDetail({ projectId, onBack, onDeleted }: { projectId: string; onBack: () => void; onDeleted: () => void }) {
  const invalidate = useInvalidateProjects()
  const projectQuery = useQuery({ queryKey: ['project', projectId], queryFn: () => fetchProject(projectId) })
  const [editing, setEditing] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [goalOrder, setGoalOrder] = useState<GoalOrder>('progress')
  const remove = useMutation({
    mutationFn: () => deleteProject(projectId),
    onSuccess: () => {
      invalidate()
      onDeleted()
    },
  })
  const project = projectQuery.data

  return (
    <Stack gap="md">
      <Group justify="space-between" wrap="nowrap">
        <Group gap="xs" wrap="nowrap">
          <ActionIcon variant="subtle" aria-label="Back" onClick={onBack}>
            <BackIcon size={16} />
          </ActionIcon>
          {project ? (
            <Title order={4}>
              {project.icon ? `${project.icon} ` : ''}
              {project.name}
            </Title>
          ) : null}
          {project?.completed ? (
            <Badge color={achievedColor} leftSection={<CompletedIcon size={12} />}>
              Done
            </Badge>
          ) : null}
        </Group>
        {project && !project.owned ? (
          <Badge variant="light" color={sharedColor} leftSection={<PublicIcon size={10} />} style={{ textTransform: 'none' }}>
            Shared by {project.owner}
          </Badge>
        ) : null}
        {project?.owned ? (
          <Group gap={4} wrap="nowrap">
            {project.visibility === 'shared' ? (
              <ShareButton
                size={28}
                content={() => ({
                  title: project.name,
                  text: `My juggling project "${project.name}" on Go Juggle`,
                  url: window.location.origin + projectHref(project.id),
                })}
              />
            ) : (
              <PrivateBadge tooltip="Only you can see this project; make it shared under Edit to send someone its link" />
            )}
            <Button size="xs" variant="subtle" leftSection={<EditIcon size={14} />} onClick={() => setEditing(true)}>
              Edit
            </Button>
            {confirmingDelete ? (
              <>
                <Button size="xs" color={dangerColor} onClick={() => remove.mutate()} loading={remove.isPending}>
                  Delete project
                </Button>
                <Button size="xs" variant="subtle" onClick={() => setConfirmingDelete(false)}>
                  Cancel
                </Button>
              </>
            ) : (
              <Tooltip label="Delete project (its goals stay)">
                <ActionIcon color={dangerColor} variant="subtle" aria-label="Delete project" onClick={() => setConfirmingDelete(true)}>
                  <DeleteIcon size={16} />
                </ActionIcon>
              </Tooltip>
            )}
          </Group>
        ) : null}
      </Group>
      {projectQuery.error ? (
        <Alert color={dangerColor} title="Unable to load project">
          {(projectQuery.error as Error).message}
        </Alert>
      ) : null}
      {project ? (
        <>
          {project.description ? (
            <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
              {project.description}
            </Text>
          ) : null}
          <ProjectProgress total={project.totalCompletion} relative={project.relativeCompletion} size="lg" />
          <Stack gap="sm">
            <Group justify="space-between" gap="xs">
              <Group gap="xs">
                <Text size="sm" fw={500}>
                  Goals
                </Text>
                <Text size="sm" c="dimmed" data-testid="project-goal-count">
                  {project.goals.length === 0
                    ? 'none yet'
                    : `${project.goals.length} ${project.goals.length === 1 ? 'goal' : 'goals'}, ${project.goals.filter((g) => g.achieved).length} achieved`}
                </Text>
              </Group>
              {project.goals.length > 1 ? (
                <Select
                  size="xs"
                  aria-label="Sort goals"
                  leftSection={<SortDescendingIcon size={14} />}
                  data={goalOrderOptions}
                  value={goalOrder}
                  onChange={(v) => v && setGoalOrder(v as GoalOrder)}
                  allowDeselect={false}
                  w={170}
                />
              ) : null}
            </Group>
            {project.goals.length === 0 ? (
              <Text size="sm" c="dimmed">
                {project.owned ? "Add one of your goals below, or set a new goal on a trick's page." : 'This project has no goals yet.'}
              </Text>
            ) : null}
            {sortGoals(project.goals, goalOrder).map((g) => (
              <ProjectGoalRow key={g.id} project={project} goal={g} />
            ))}
            {project.owned ? <AddGoalPicker project={project} /> : null}
          </Stack>
          <Modal opened={editing} onClose={() => setEditing(false)} title="Edit project">
            <ProjectForm key={project.updatedAt} initial={project} withGoals={false} submitLabel="Save" onDone={() => setEditing(false)} />
          </Modal>
        </>
      ) : null}
    </Stack>
  )
}

function ProjectsOrDetail() {
  const { projectId } = useParams()
  const { back, leave } = useBackNavigation('/apps/projects')
  const legacy = legacyResourceHref(useLocation().search)
  if (legacy) return <Navigate to={legacy} replace />
  // A shared project's page needs no account; the overview does.
  if (projectId) return <ProjectDetail key={projectId} projectId={projectId} onBack={back} onDeleted={leave} />
  return (
    <RequireSession>
      <ProjectsOverview />
    </RequireSession>
  )
}

/**
 * Projects: named groups of goals, done once every goal is. Each shows
 * two completions in one bar: goals achieved, and how far along all of
 * them are counting partial progress.
 */
export function ProjectsPanel() {
  return <ProjectsOrDetail />
}
