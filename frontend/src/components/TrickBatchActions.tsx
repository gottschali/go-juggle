import { Alert, Anchor, Button, Group, Modal, Popover, SegmentedControl, Select, Stack, Text, TextInput } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { errorMessage } from '../api/auth'
import { setGoalBatch } from '../api/goals'
import { createProject, fetchProjects } from '../api/projects'
import { assignTag, createTag, fetchTags } from '../api/tags'
import type { GoalStat, Metric, Tag } from '../api/types'
import { GoalIcon, TagIcon } from '../icons'
import { goalSummary } from '../lib/goals'
import { projectHref } from '../lib/routes'
import { uuidv7 } from '../lib/uuid'
import { CreatableSelect } from './CreatableSelect'
import { MetricValueInput } from './MetricValueInput'
import { dangerColor } from '../colors'

/** Runs fn over items a few at a time, so a big batch doesn't open hundreds of requests at once. */
async function inChunks<T>(items: T[], fn: (item: T) => Promise<unknown>, size = 8) {
  for (let i = 0; i < items.length; i += size) {
    await Promise.all(items.slice(i, i + size).map(fn))
  }
}

/** Puts one tag (picked, or created on the spot) on every trick. */
function BatchTagButton({ trickIds }: { trickIds: string[] }) {
  const queryClient = useQueryClient()
  const [opened, setOpened] = useState(false)
  const tagsQuery = useQuery({ queryKey: ['tags'], queryFn: fetchTags, enabled: opened })
  const tag = useMutation({
    mutationFn: async (pick: { tagId: string } | { name: string }) => {
      const tagId = 'tagId' in pick ? pick.tagId : (await createTag(uuidv7(), pick.name)).id
      await inChunks(trickIds, (trickId) => assignTag(trickId, tagId))
    },
    onSuccess: () => {
      setOpened(false)
      for (const key of ['tag-assignments', 'tags', 'trick-tags']) queryClient.invalidateQueries({ queryKey: [key] })
    },
  })
  return (
    <Popover opened={opened} onChange={setOpened} position="bottom-start" shadow="md" trapFocus>
      <Popover.Target>
        <Button size="xs" variant="light" leftSection={<TagIcon size={14} />} onClick={() => setOpened((o) => !o)} loading={tag.isPending}>
          Tag
        </Button>
      </Popover.Target>
      <Popover.Dropdown p="xs">
        <Stack gap={4}>
          <Text size="xs" c="dimmed">
            Tag {trickIds.length} {trickIds.length === 1 ? 'trick' : 'tricks'} with
          </Text>
          <CreatableSelect
            placeholder="Tag name"
            size="xs"
            data={(tagsQuery.data ?? []).map((t: Tag) => ({ value: t.id, label: t.name }))}
            value={null}
            onSelect={(tagId) => tag.mutate({ tagId })}
            onCreate={(name) => tag.mutate({ name })}
            creating={tag.isPending}
          />
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}

type ProjectChoice = 'none' | 'existing' | 'new'

/**
 * Sets the same goal (e.g. best ≥ 100 catches) on every trick, and can
 * gather the goals into a project, new or existing. A trick that already
 * has that goal keeps it.
 */
function BatchGoalModal({ trickIds, opened, onClose }: { trickIds: string[]; opened: boolean; onClose: () => void }) {
  const queryClient = useQueryClient()
  const projectsQuery = useQuery({ queryKey: ['projects'], queryFn: fetchProjects, enabled: opened })
  const [metric, setMetric] = useState<Metric>('catches')
  const [stat, setStat] = useState<GoalStat>('best')
  const [target, setTarget] = useState<number | ''>(100)
  const [projectChoice, setProjectChoice] = useState<ProjectChoice>('none')
  const [projectId, setProjectId] = useState<string | null>(null)
  const [projectName, setProjectName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ goals: number; projectId?: string; projectName?: string } | null>(null)

  const save = useMutation({
    mutationFn: async () => {
      let project: { id: string; name: string } | undefined
      if (projectChoice === 'new') {
        project = await createProject({ id: uuidv7(), name: projectName.trim() })
      } else if (projectChoice === 'existing' && projectId) {
        project = projectsQuery.data?.find((p) => p.id === projectId)
      }
      const goals = await setGoalBatch({
        metric,
        stat,
        comparator: 'gte',
        projectId: project?.id,
        items: trickIds.map((trickId) => ({ id: uuidv7(), trickId, target: Number(target) })),
      })
      return { goals: goals.length, projectId: project?.id, projectName: project?.name }
    },
    onSuccess: (result) => {
      setError(null)
      setDone(result)
      for (const key of ['goals', 'projects', 'project']) queryClient.invalidateQueries({ queryKey: [key] })
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  const close = () => {
    setDone(null)
    setError(null)
    onClose()
  }
  const projectMissing =
    (projectChoice === 'new' && !projectName.trim()) || (projectChoice === 'existing' && !projectId)

  return (
    <Modal opened={opened} onClose={close} title={`Set a goal for ${trickIds.length} ${trickIds.length === 1 ? 'trick' : 'tricks'}`}>
      {done ? (
        <Stack gap="sm">
          <Text size="sm">
            Every trick now has the goal {goalSummary({ metric, stat, comparator: 'gte', target: Number(target) })}
            {done.projectId ? (
              <>
                , gathered in{' '}
                <Anchor component={Link} to={projectHref(done.projectId)} onClick={close}>
                  {done.projectName}
                </Anchor>
              </>
            ) : null}
            .
          </Text>
          <Group justify="flex-end">
            <Button onClick={close}>Close</Button>
          </Group>
        </Stack>
      ) : (
        <Stack gap="sm">
          <Group gap="xs" align="flex-end">
            <Select
              size="xs"
              label="Stat"
              value={stat}
              onChange={(v) => setStat((v ?? 'best') as GoalStat)}
              data={[
                { value: 'best', label: 'Best' },
                { value: 'mean', label: 'Mean' },
                { value: 'total', label: 'Total' },
              ]}
              allowDeselect={false}
              w={100}
            />
            <Stack gap={2}>
              <Text size="xs" fw={500}>
                At least
              </Text>
              <MetricValueInput
                metric={metric}
                onMetricChange={(m) => {
                  if (m !== metric) setTarget('')
                  setMetric(m)
                }}
                value={target}
                onValueChange={setTarget}
              />
            </Stack>
          </Group>
          <Stack gap={4}>
            <Text size="xs" fw={500}>
              Project
            </Text>
            <SegmentedControl
              size="xs"
              value={projectChoice}
              onChange={(v) => setProjectChoice(v as ProjectChoice)}
              data={[
                { value: 'none', label: 'None' },
                { value: 'new', label: 'New project' },
                { value: 'existing', label: 'Existing', disabled: (projectsQuery.data ?? []).length === 0 },
              ]}
            />
            {projectChoice === 'new' ? (
              <TextInput size="xs" placeholder="Project name" value={projectName} onChange={(e) => setProjectName(e.currentTarget.value)} />
            ) : null}
            {projectChoice === 'existing' ? (
              <Select
                size="xs"
                placeholder="Pick a project"
                data={(projectsQuery.data ?? []).map((p) => ({ value: p.id, label: p.name }))}
                value={projectId}
                onChange={setProjectId}
                searchable
              />
            ) : null}
          </Stack>
          <Text size="xs" c="dimmed">
            A trick that already has this goal keeps it instead of getting a second one.
          </Text>
          {error ? (
            <Alert color={dangerColor} title="Could not set the goals">
              {error}
            </Alert>
          ) : null}
          <Group justify="flex-end">
            <Button variant="default" onClick={close}>
              Cancel
            </Button>
            <Button onClick={() => save.mutate()} loading={save.isPending} disabled={target === '' || projectMissing}>
              Set {trickIds.length} {trickIds.length === 1 ? 'goal' : 'goals'}
            </Button>
          </Group>
        </Stack>
      )}
    </Modal>
  )
}

/**
 * What can be done to many tricks at once: tag them all, or give them all
 * the same goal (optionally gathered in a project).
 */
export function TrickBatchActions({ trickIds }: { trickIds: string[] }) {
  const [settingGoal, setSettingGoal] = useState(false)
  return (
    <Group gap="xs">
      <BatchTagButton trickIds={trickIds} />
      <Button size="xs" variant="light" leftSection={<GoalIcon size={14} />} onClick={() => setSettingGoal(true)}>
        Set goal
      </Button>
      <BatchGoalModal trickIds={trickIds} opened={settingGoal} onClose={() => setSettingGoal(false)} />
    </Group>
  )
}
