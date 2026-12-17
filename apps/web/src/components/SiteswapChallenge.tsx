import {
  Alert,
  Anchor,
  Button,
  Group,
  Modal,
  Paper,
  Progress,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ErrorAlert } from './ErrorAlert'
import { achieveGoal, setGoalBatch } from '../api/goals'
import { createList } from '../api/lists'
import { trickQueries } from '../api/tricks'
import type { SiteswapChallenge } from '../hooks/useSiteswapChallenge'
import { CompletedIcon, GoalIcon, TrickListsIcon } from '../icons'
import { invalidateGoals } from '../lib/invalidate'
import { listHref, trickHref } from '../lib/routes'
import { challengeGoalKey, challengeGoalText, type ChallengeStats } from '../lib/siteswapChallenge'
import { uuidv7 } from '../lib/uuid'
import { achievedColor, partialColor, partialTextColor } from '../colors'
import { GoalAchieveButton } from './GoalAchieveButton'
import { LoginButton } from './LoginButton'
import { StatusMark } from './StatusMark'
import { useTranslation } from 'react-i18next'

/**
 * Creates the challenge list (unless it exists) and sets a custom goal
 * per entry on it, each on the user's trick for that siteswap. Safe to
 * run again: equal goals are reused, so it only fills in what's missing.
 * Switching a list of catch goals over takes those off it, and keeps the
 * ticks made by hand.
 */
function useStartChallenge(challenge: SiteswapChallenge) {
  const queryClient = useQueryClient()
  const { spec, entries, list, legacyGoals } = challenge
  return useMutation({
    mutationFn: async () => {
      const target =
        list ??
        (await createList(uuidv7(), {
          name: spec.name,
          description: spec.description,
          icon: 'Target',
          visibility: 'private',
        }))
      const goals = await setGoalBatch({
        listId: target.id,
        replaceListGoals: legacyGoals.length > 0,
        items: entries.map((e) => ({
          id: uuidv7(),
          siteswap: e.key,
          description: challengeGoalText(spec, e),
        })),
      })
      const ticked = new Map<string, string>()
      for (const g of legacyGoals) {
        const key = challengeGoalKey(spec, g)
        if (key && g.achievedAt) ticked.set(key, g.achievedAt)
      }
      for (const [i, goal] of goals.entries()) {
        const at = ticked.get(entries[i].key)
        if (at && !goal.achieved) await achieveGoal(goal.id, at)
      }
    },
    onSuccess: () => {
      invalidateGoals(queryClient)
      queryClient.invalidateQueries({ queryKey: trickQueries.all() })
    },
    // In the confirmation, or under the bar once that is closed.
    meta: { showsError: true },
  })
}

/** Done in solid, partly done (a rotation is) in a lighter shade on top. */
function ChallengeProgress({ stats, noun }: { stats: ChallengeStats; noun: string }) {
  const { t } = useTranslation()
  return (
    <Progress.Root size="md" radius="xl">
      <Tooltip
        label={t('ui.percentDoneOfNounDone', '{{percentDone}}% of {{noun}} done', {
          percentDone: stats.percentDone,
          noun,
        })}
      >
        <Progress.Section value={stats.percentDone} color={achievedColor} />
      </Tooltip>
      <Tooltip
        label={t(
          'ui.percentAnyCountingTheOnesARotationOf',
          '{{percentAny}}% counting the ones a rotation of which is done',
          { percentAny: stats.percentAny },
        )}
      >
        <Progress.Section value={stats.percentAny - stats.percentDone} color={partialColor} />
      </Tooltip>
    </Progress.Root>
  )
}

/** A page's challenge: how far along the user is, or how to start. */
export function ChallengeBar({
  challenge,
  summary,
  pitch,
  where,
  noun,
}: {
  challenge: SiteswapChallenge
  /** The first line, about the dataset. */
  summary: ReactNode
  /** Why to start, shown until the user has. */
  pitch: string
  /** Where each one is to be juggled, e.g. "in its town". */
  where: string
  /** What the entries are, in the plural: "postal codes". */
  noun: string
}) {
  const { t } = useTranslation()
  const { spec, entries, stats, list, loggedIn, legacyGoals } = challenge
  const [confirming, setConfirming] = useState(false)
  const start = useStartChallenge(challenge)
  // Entries the challenge has no goal for yet, e.g. after the dataset grew.
  const missing = list ? entries.filter((e) => !challenge.goal(e.key)).length : entries.length
  const legacy = legacyGoals.length

  const run = () =>
    start.mutate(undefined, {
      onSuccess: () => setConfirming(false),
    })

  return (
    <Paper p="sm" radius="md">
      <Group justify="space-between" mb="xs" wrap="wrap">
        <Text size="sm">{summary}</Text>
        {list ? (
          <Group gap="md">
            <Text size="sm" data-testid="challenge-completion">
              <Text span fw={600} c={achievedColor}>
                {stats.done} / {stats.total}
              </Text>{' '}
              {t('ui.donePercentDone', 'done ({{percentDone}}%)', {
                percentDone: stats.percentDone,
              })}
            </Text>
            <Text size="sm" c="dimmed" data-testid="challenge-partial">
              <Text span fw={600} c={partialTextColor}>
                +{stats.partial}
              </Text>{' '}
              {t('ui.byRotationPercentAny', 'by rotation ({{percentAny}}%)', {
                percentAny: stats.percentAny,
              })}
            </Text>
            <Anchor component={Link} to={listHref(list.id)} size="sm">
              <Group gap={4} wrap="nowrap">
                <TrickListsIcon size={14} />
                {t('shared.list', 'List')}
              </Group>
            </Anchor>
          </Group>
        ) : null}
      </Group>
      {list ? (
        <Stack gap="xs">
          <ChallengeProgress stats={stats} noun={noun} />
          {legacy > 0 ? (
            <Alert color={partialColor} p="xs">
              <Group gap="xs" justify="space-between" wrap="wrap">
                <Text size="xs">
                  {t(
                    'ui.legacyOfYourChallengesGoalsAreCatchGoals',
                    "{{legacy}} of your challenge's goals are catch goals, which practice anywhere completes. Switch to goals you tick off by hand once you have juggled the pattern {{where}}. The catch goals stay on their tricks; the ones you marked achieved by hand stay ticked.",
                    { legacy, where },
                  )}
                </Text>
                <Button size="compact-xs" onClick={run} loading={start.isPending}>
                  {t('ui.switch', 'Switch')}
                </Button>
              </Group>
            </Alert>
          ) : missing > 0 ? (
            <Group gap="xs">
              <Text size="xs" c="dimmed">
                {t('shared.countOfTheNounHaveNoGoalInYourChallenge', {
                  defaultValue_one: '{{count}} of the {{noun}} has no goal in your challenge yet.',
                  defaultValue_other:
                    '{{count}} of the {{noun}} have no goal in your challenge yet.',
                  count: missing,
                  noun,
                })}
              </Text>
              <Button size="compact-xs" variant="light" onClick={run} loading={start.isPending}>
                {t('shared.addThem', {
                  defaultValue_one: 'Add it',
                  defaultValue_other: 'Add them',
                  count: missing,
                })}
              </Button>
            </Group>
          ) : null}
        </Stack>
      ) : (
        <Group gap="xs" justify="space-between" wrap="wrap">
          <Text size="sm" c="dimmed">
            {pitch}
          </Text>
          {loggedIn ? (
            <Button
              size="xs"
              leftSection={<GoalIcon size={14} />}
              onClick={() => setConfirming(true)}
            >
              {t('ui.startTheName', 'Start the {{name}}', { name: spec.name })}
            </Button>
          ) : (
            <LoginButton label={t('ui.logInToTakeTheChallenge', 'Log in to take the challenge')} />
          )}
        </Group>
      )}
      {!confirming ? (
        <ErrorAlert
          error={start.error}
          mt="xs"
          title={t('ui.couldNotUpdateTheChallenge', 'Could not update the challenge')}
        />
      ) : null}

      <Modal
        opened={confirming}
        onClose={() => setConfirming(false)}
        title={t('ui.startTheName', 'Start the {{name}}', { name: spec.name })}
      >
        <Stack gap="sm">
          <Text size="sm">
            {t(
              'ui.thisAddsATrickListCalledNameWithAGoalFor',
              'This adds a trick list called "{{name}}" with a goal for each of the {{length}} {{noun}}: juggle its pattern {{where}}.',
              { name: spec.name, length: entries.length, noun, where },
            )}
          </Text>
          <Text size="sm">
            {t(
              'ui.eachGoalGoesOnYourTrickForThatSiteswap',
              "Each goal goes on your trick for that siteswap; the ones you don't have yet are added to your trick library and to the list. Practice doesn't complete these goals: tick each one off by hand once you have done it, here or on the trick's page.",
            )}
          </Text>
          <ErrorAlert
            error={start.error}
            title={t('ui.couldNotStartTheChallenge', 'Could not start the challenge')}
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setConfirming(false)}>
              {t('common:cancel', 'Cancel')}
            </Button>
            <Button onClick={run} loading={start.isPending}>
              {t('shared.start', 'Start')}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Paper>
  )
}

/**
 * An entry's place in the challenge: a badge for done or partly done, and
 * while it isn't done, a button to tick its goal off and a link to its
 * trick.
 */
export function ChallengeStatusCell({
  entryKey,
  challenge,
}: {
  entryKey: string
  challenge: SiteswapChallenge
}) {
  const { t } = useTranslation()
  const status = challenge.status(entryKey)
  const goal = challenge.goal(entryKey)
  return (
    <Group gap={6} wrap="nowrap" data-testid={`challenge-status-${entryKey}`}>
      {status === 'done' ? (
        <StatusMark icon={CompletedIcon} color={achievedColor}>
          {t('common:done', 'Done')}
        </StatusMark>
      ) : status === 'partial' ? (
        <StatusMark
          color={achievedColor}
          tooltip={t('ui.aRotationOfThisSiteswapIsDone', 'A rotation of this siteswap is done')}
        >
          {t('ui.rotation', 'Rotation')}
        </StatusMark>
      ) : null}
      {goal && status !== 'done' ? (
        <>
          <GoalAchieveButton goal={goal} />
          <Anchor component={Link} to={trickHref(goal.trickId)} size="xs">
            {t('shared.trick', 'Trick')}
          </Anchor>
        </>
      ) : null}
    </Group>
  )
}
