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
import { useTranslation, Trans } from 'react-i18next'
import { noun, type Noun } from '../lib/noun'
import { failedText } from '../lib/translationText'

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
function ChallengeProgress({ stats, counting }: { stats: ChallengeStats; counting: Noun }) {
  const { t } = useTranslation()
  return (
    <Progress.Root size="md" radius="xl">
      <Tooltip
        label={t('plans.challenge.percentDoneNounDone', {
          percentDone: stats.percentDone,
          noun: noun(counting, 2),
        })}
      >
        <Progress.Section value={stats.percentDone} color={achievedColor} />
      </Tooltip>
      <Tooltip
        label={t('plans.challenge.percentAnyCountingRotation', { percentAny: stats.percentAny })}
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
  counting,
}: {
  challenge: SiteswapChallenge
  /** The first line, about the dataset. */
  summary: ReactNode
  /** Why to start, shown until the user has. */
  pitch: string
  /** Where each one is to be juggled, e.g. "in its town". */
  where: string
  /** What the entries are: "postalCode". */
  counting: Noun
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
              <Trans
                i18nKey="plans.challenge.done"
                values={{ done: stats.done, total: stats.total, percent: stats.percentDone }}
                components={{ count: <Text span fw={600} c={achievedColor} /> }}
              />
            </Text>
            <Text size="sm" c="dimmed" data-testid="challenge-partial">
              <Trans
                i18nKey="plans.challenge.byRotation"
                values={{ partial: stats.partial, percent: stats.percentAny }}
                components={{ count: <Text span fw={600} c={partialTextColor} /> }}
              />
            </Text>
            <Anchor component={Link} to={listHref(list.id)} size="sm">
              <Group gap={4} wrap="nowrap">
                <TrickListsIcon size={14} />
                {noun('list', 1, 'title')}
              </Group>
            </Anchor>
          </Group>
        ) : null}
      </Group>
      {list ? (
        <Stack gap="xs">
          <ChallengeProgress stats={stats} counting={counting} />
          {legacy > 0 ? (
            <Alert color={partialColor} p="xs">
              <Group gap="xs" justify="space-between" wrap="wrap">
                <Text size="xs">
                  {t('plans.challenge.legacyChallengesGoals', { legacy, where })}
                </Text>
                <Button size="compact-xs" onClick={run} loading={start.isPending}>
                  {t('plans.challenge.switch')}
                </Button>
              </Group>
            </Alert>
          ) : missing > 0 ? (
            <Group gap="xs">
              <Text size="xs" c="dimmed">
                {t('plans.challenge.countNounNo', { count: missing, noun: noun(counting, 2) })}
              </Text>
              <Button size="compact-xs" variant="light" onClick={run} loading={start.isPending}>
                {t('plans.challenge.addThem', { count: missing })}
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
              {t('plans.challenge.startName', { name: spec.name })}
            </Button>
          ) : (
            <LoginButton label={t('plans.challenge.logTakeChallenge')} />
          )}
        </Group>
      )}
      {!confirming ? (
        <ErrorAlert
          error={start.error}
          mt="xs"
          title={failedText('update', t('plans.challenge.theChallenge'))}
        />
      ) : null}

      <Modal
        opened={confirming}
        onClose={() => setConfirming(false)}
        title={t('plans.challenge.startName', { name: spec.name })}
      >
        <Stack gap="sm">
          <Text size="sm">
            {t('plans.challenge.addsTrickList', {
              name: spec.name,
              length: entries.length,
              noun: noun(counting, 2),
              where,
            })}
          </Text>
          <Text size="sm">{t('plans.challenge.goalGoesTrick')}</Text>
          <ErrorAlert
            error={start.error}
            title={failedText('start', t('plans.challenge.theChallenge'))}
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setConfirming(false)}>
              {t('common.cancel')}
            </Button>
            <Button onClick={run} loading={start.isPending}>
              {t('common.start')}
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
          {t('common.done')}
        </StatusMark>
      ) : status === 'partial' ? (
        <StatusMark color={achievedColor} tooltip={t('plans.challenge.rotationSiteswapDone')}>
          {t('plans.challenge.rotation')}
        </StatusMark>
      ) : null}
      {goal && status !== 'done' ? (
        <>
          <GoalAchieveButton goal={goal} />
          <Anchor component={Link} to={trickHref(goal.trickId)} size="xs">
            {noun('trick', 1, 'title')}
          </Anchor>
        </>
      ) : null}
    </Group>
  )
}
