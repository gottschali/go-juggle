import { Alert, Anchor, Badge, Button, Group, Modal, Paper, Progress, Stack, Text, Tooltip } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { errorMessage } from '../api/auth'
import { setGoalBatch } from '../api/goals'
import { createProject } from '../api/projects'
import type { Project } from '../api/types'
import { CompletedIcon, GoalIcon, ProjectsIcon } from '../icons'
import type { PlzChallenge } from '../hooks/usePlzChallenge'
import {
  PLZ_CHALLENGE_DESCRIPTION,
  PLZ_CHALLENGE_NAME,
  plzGoalTarget,
  type ChallengeStats,
} from '../lib/plzChallenge'
import type { PlzEntry } from '../lib/plzData'
import { projectHref, trickHref } from '../lib/routes'
import { uuidv7 } from '../lib/uuid'
import { LoginForm } from './LoginForm'

/**
 * Creates the challenge project (unless it exists) and sets a goal per
 * postal code in it, each on the user's trick for that siteswap. Safe to
 * run again: equal goals are reused, so it only fills in what's missing.
 */
function useStartChallenge(entries: PlzEntry[], existing: Project | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const project =
        existing ??
        (await createProject({ id: uuidv7(), name: PLZ_CHALLENGE_NAME, description: PLZ_CHALLENGE_DESCRIPTION }))
      await setGoalBatch({
        metric: 'catches',
        stat: 'best',
        comparator: 'gte',
        projectId: project.id,
        items: entries.map((e) => ({ id: uuidv7(), siteswap: e.plz, target: plzGoalTarget(e) })),
      })
    },
    onSuccess: () => {
      for (const key of ['projects', 'project', 'goals', 'tricks']) queryClient.invalidateQueries({ queryKey: [key] })
    },
  })
}

/** Done in solid, partly done (a rotation is) in a lighter shade on top. */
function ChallengeProgress({ stats }: { stats: ChallengeStats }) {
  return (
    <Progress.Root size="md" radius="xl">
      <Tooltip label={`${stats.percentDone}% of postal codes done`}>
        <Progress.Section value={stats.percentDone} color="teal" />
      </Tooltip>
      <Tooltip label={`${stats.percentAny}% counting the ones a rotation of which is done`}>
        <Progress.Section value={stats.percentAny - stats.percentDone} color="teal.3" />
      </Tooltip>
    </Progress.Root>
  )
}

/** The page's header: how many postal codes there are, and the challenge. */
export function PlzChallengeBar({
  entries,
  challenge,
  shown,
}: {
  entries: PlzEntry[]
  challenge: PlzChallenge
  /** How many entries are visible; shown when a filter narrows the list. */
  shown?: number
}) {
  const { stats, project, loggedIn } = challenge
  const [confirming, setConfirming] = useState(false)
  const [loggingIn, setLoggingIn] = useState(false)
  const start = useStartChallenge(entries, project)
  const [error, setError] = useState<string | null>(null)
  // Postal codes the challenge has no goal for yet, e.g. after the dataset grew.
  const missing = project ? entries.filter((e) => !challenge.goal(e.plz)).length : entries.length

  const run = () =>
    start.mutate(undefined, {
      onSuccess: () => {
        setConfirming(false)
        setError(null)
      },
      onError: async (err) => setError(await errorMessage(err)),
    })

  return (
    <Paper withBorder p="sm" radius="md">
      <Group justify="space-between" mb="xs" wrap="wrap">
        <Text size="sm">
          <Text span fw={600}>
            {stats.total}
          </Text>{' '}
          postal codes are valid siteswaps
          {shown !== undefined && shown !== stats.total ? (
            <Text span c="dimmed">
              {' '}
              ({shown} shown)
            </Text>
          ) : null}
        </Text>
        {project ? (
          <Group gap="md">
            <Text size="sm" data-testid="plz-completion">
              <Text span fw={600} c="teal">
                {stats.done} / {stats.total}
              </Text>{' '}
              done ({stats.percentDone}%)
            </Text>
            <Text size="sm" c="dimmed" data-testid="plz-partial">
              <Text span fw={600} c="teal.5">
                +{stats.partial}
              </Text>{' '}
              by rotation ({stats.percentAny}%)
            </Text>
            <Anchor component={Link} to={projectHref(project.id)} size="sm">
              <Group gap={4} wrap="nowrap">
                <ProjectsIcon size={14} />
                Project
              </Group>
            </Anchor>
          </Group>
        ) : null}
      </Group>
      {project ? (
        <Stack gap="xs">
          <ChallengeProgress stats={stats} />
          {missing > 0 ? (
            <Group gap="xs">
              <Text size="xs" c="dimmed">
                {missing} postal {missing === 1 ? 'code has' : 'codes have'} no goal in your challenge yet.
              </Text>
              <Button size="compact-xs" variant="light" onClick={run} loading={start.isPending}>
                Add {missing === 1 ? 'it' : 'them'}
              </Button>
            </Group>
          ) : null}
        </Stack>
      ) : (
        <Group gap="xs" justify="space-between" wrap="wrap">
          <Text size="sm" c="dimmed">
            Collect them all: the PLZ Challenge tracks which ones you can juggle.
          </Text>
          {loggedIn ? (
            <Button size="xs" leftSection={<GoalIcon size={14} />} onClick={() => setConfirming(true)}>
              Start the PLZ Challenge
            </Button>
          ) : (
            <Button size="xs" variant="light" onClick={() => setLoggingIn(true)}>
              Log in to take the challenge
            </Button>
          )}
        </Group>
      )}
      {error && !confirming ? (
        <Alert color="red" mt="xs" title="Could not update the challenge">
          {error}
        </Alert>
      ) : null}

      <Modal opened={confirming} onClose={() => setConfirming(false)} title="Start the PLZ Challenge">
        <Stack gap="sm">
          <Text size="sm">
            This adds a project called "{PLZ_CHALLENGE_NAME}" with one goal for each of the {entries.length} postal codes:
            a qualify, twice as many catches as the pattern has balls.
          </Text>
          <Text size="sm">
            Each goal goes on your trick for that siteswap; the ones you don't have yet are added to your trick
            library. Log practice or mark a goal achieved on its trick's page, and it shows up here.
          </Text>
          {error ? (
            <Alert color="red" title="Could not start the challenge">
              {error}
            </Alert>
          ) : null}
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button onClick={run} loading={start.isPending}>
              Start
            </Button>
          </Group>
        </Stack>
      </Modal>
      <Modal opened={loggingIn && !loggedIn} onClose={() => setLoggingIn(false)} title="Log in">
        <LoginForm />
      </Modal>
    </Paper>
  )
}

/**
 * A postal code's place in the challenge: a badge for done or partly done,
 * and a link to its goal, where it can be ticked off.
 */
export function PlzStatusCell({ plz, challenge }: { plz: string; challenge: PlzChallenge }) {
  const status = challenge.status(plz)
  const goal = challenge.goal(plz)
  return (
    <Group gap={6} wrap="nowrap" data-testid={`plz-status-${plz}`}>
      {status === 'done' ? (
        <Badge color="teal" variant="filled" size="sm" leftSection={<CompletedIcon size={11} />}>
          Done
        </Badge>
      ) : status === 'partial' ? (
        <Tooltip label="A rotation of this siteswap is done">
          <Badge color="teal" variant="light" size="sm">
            Rotation
          </Badge>
        </Tooltip>
      ) : null}
      {goal && status !== 'done' ? (
        <Anchor component={Link} to={trickHref(goal.trickId)} size="xs">
          Goal
        </Anchor>
      ) : null}
    </Group>
  )
}
