import { Alert, Button, Group, NumberInput, Stack, Text } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { planQueries, setPlanEntryPyramid } from '../api/plans'
import { logPractice, practiceQueries, savePyramidRun } from '../api/practice'
import type { PlanEntry, PyramidRun, Trick } from '../api/types'
import { achievedColor, dangerColor, warningColor } from '../colors'
import { usePyramidBasis } from '../hooks/usePyramidBasis'
import { DroppedRepIcon, MadeRepIcon } from '../icons'
import { fieldHintProps } from '../lib/fieldHint'
import { invalidatePracticeData } from '../lib/invalidate'
import {
  activeRow,
  coachAdvice,
  generatePyramid,
  lowerRemainingRows,
  lowerTarget,
  pyramidSettings,
  recordAttempt,
  rowProgress,
  runFinished,
  type PyramidRunState,
} from '../lib/pyramid'
import { uuidv7 } from '../lib/uuid'
import { ErrorText } from './ErrorAlert'
import { FieldLabel } from './FieldLabel'
import { PyramidBestInput } from './PyramidSetupModal'
import { PyramidRows } from './PyramidRows'

/** A run as the panel holds it and a save sends it whole. */
interface Run extends PyramidRunState {
  id: string
  sessionId: string
  planItemId: string
  completedAt: string | null
}

/** A stored run, its lists never null (the API sends an empty one as null). */
const fromServer = (r: PyramidRun): Run => ({
  id: r.id,
  sessionId: r.sessionId,
  planItemId: r.planItemId,
  rows: r.rows ?? [],
  strict: r.strict,
  result: (r.result ?? []).map((row) => ({ attempts: row.attempts ?? [] })),
  completedAt: r.completedAt,
})

const percent = (share: number) => Math.round(share * 100)

/**
 * A trick entry's pyramid being practised, inline under the entry in a
 * running session. Rows go bottom to top; Made it and Dropped act on the
 * active row only, and the top row takes how far the run went. Every
 * attempt saves the run, and a made rep is logged as an ordinary catches
 * log, so the best and goals read it. The coach speaks only between rows
 * and at the end. Counting only: the session's timer keeps the time.
 */
export function PyramidPanel({
  entry,
  trick,
  sessionId,
}: {
  entry: PlanEntry
  trick: Trick
  sessionId: string
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const settings = pyramidSettings(entry.pyramid)
  const { props, best, loading } = usePyramidBasis(trick)
  const runs = useQuery(planQueries.pyramidRuns(sessionId))
  // The run as the panel last left it: ahead of the server while saves
  // queue, so a refetch in between cannot take a tap back.
  const [local, setLocal] = useState<Run | null>(null)
  // "Start another" sets the stored run aside for a fresh one.
  const [fresh, setFresh] = useState<string | null>(null)
  const [reached, setReached] = useState<string | number>('')
  const [dismissed, setDismissed] = useState<string | null>(null)

  const last = runs.data?.filter((r) => r.planItemId === entry.id).at(-1)
  const stored = last && last.id !== fresh ? fromServer(last) : null
  const current = local ?? stored
  const [draftId, setDraftId] = useState(uuidv7)
  const run: Run | null =
    current ??
    (best === null
      ? null
      : {
          id: draftId,
          sessionId,
          planItemId: entry.id,
          rows: generatePyramid(props, best, settings),
          strict: settings.strictDrops,
          result: [],
          completedAt: null,
        })

  const save = async (next: Run) => {
    setLocal(next)
    await savePyramidRun({
      id: next.id,
      sessionId: next.sessionId,
      planItemId: next.planItemId,
      rows: next.rows,
      strict: next.strict,
      result: next.result,
      completedAt: next.completedAt ?? undefined,
    })
  }

  const attempt = useMutation({
    mutationFn: async ({ base, made }: { base: Run; made: boolean }) => {
      const row = activeRow(base)
      const top = row === base.rows.length - 1
      const typed = top && reached !== '' ? Number(reached) : null
      let next = recordAttempt(base, made)
      if (runFinished(next)) next = { ...next, completedAt: new Date().toISOString() }
      // The run first: the log points at it, and the outbox keeps the order.
      await save(next)
      if (made || typed !== null) {
        const catches = typed ?? base.rows[row].catches
        await logPractice({
          id: uuidv7(),
          sessionId,
          trickId: trick.id,
          metric: 'catches',
          attempts: 1,
          sumValue: catches,
          maxValue: catches,
          minValue: catches,
          performedAt: new Date().toISOString(),
          pyramidRunId: next.id,
          pyramidRow: row,
        })
      }
      return next
    },
    onSuccess: (next) => {
      setReached('')
      invalidatePracticeData(queryClient, trick.id)
      void queryClient.invalidateQueries({
        queryKey: practiceQueries.sessionLogs(sessionId).queryKey,
      })
      if (next.completedAt)
        void queryClient.invalidateQueries({ queryKey: planQueries.entries(sessionId).queryKey })
    },
    meta: { showsError: true },
  })

  const lowerNext = useMutation({
    mutationFn: () => setPlanEntryPyramid(entry.id, lowerTarget(entry.pyramid)),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: planQueries.entries(sessionId).queryKey }),
    meta: { showsError: true },
  })

  if (!run) return loading || runs.isLoading ? null : <PyramidBestInput trick={trick} />

  const row = activeRow(run)
  const finished = runFinished(run)
  const advice = coachAdvice(run, settings.targetAccuracy)
  const adviceKey = advice ? `${run.id}:${advice.kind === 'row' ? advice.row : 'end'}` : null
  const attempts = run.result.flatMap((r) => r.attempts)
  const top = row === run.rows.length - 1

  return (
    <Stack gap="xs" py="xs">
      <PyramidRows run={run} live />

      {advice && adviceKey !== dismissed ? (
        <Alert color={warningColor} p="xs">
          <Stack gap={6}>
            <Text size="sm">
              {advice.kind === 'row'
                ? t('plans.pyramid.coachRow', {
                    row: advice.row + 1,
                    accuracy: percent(advice.accuracy),
                    target: settings.targetAccuracy,
                  })
                : t('plans.pyramid.coachOverall', {
                    accuracy: percent(advice.accuracy),
                    target: settings.targetAccuracy,
                  })}
            </Text>
            <Group gap="xs">
              <Button
                size="compact-sm"
                variant="light"
                color={warningColor}
                loading={lowerNext.isPending}
                onClick={() => {
                  if (advice.kind === 'row') void save(lowerRemainingRows(run, props))
                  else lowerNext.mutate()
                  setDismissed(adviceKey)
                }}
              >
                {t('plans.pyramid.lower')}
              </Button>
              <Button size="compact-sm" variant="subtle" onClick={() => setDismissed(adviceKey)}>
                {t('common.dismiss')}
              </Button>
            </Group>
          </Stack>
        </Alert>
      ) : null}

      {finished ? (
        <Group gap="xs" justify="space-between">
          <Text size="sm">
            {t('plans.pyramid.finished', {
              made: attempts.filter(Boolean).length,
              attempts: attempts.length,
            })}
          </Text>
          <Button
            size="xs"
            variant="light"
            onClick={() => {
              setFresh(run.id)
              setLocal(null)
              setDraftId(uuidv7())
            }}
          >
            {t('plans.pyramid.again')}
          </Button>
        </Group>
      ) : (
        <Stack gap={6}>
          <Text size="sm" fw={500}>
            {top
              ? t('plans.pyramid.topNow', { catches: run.rows[row].catches })
              : t('plans.pyramid.rowNow', {
                  row: row + 1,
                  rows: run.rows.length,
                  rep: rowProgress(run, row) + 1,
                  reps: run.rows[row].reps,
                  catches: run.rows[row].catches,
                })}
          </Text>
          {top ? (
            <Stack gap={2}>
              <FieldLabel
                fieldId="pyramid-reached"
                label={t('plans.pyramid.reached')}
                hintLabel={t('plans.pyramid.aboutReached')}
                hint={t('plans.pyramid.reachedHint')}
              />
              <NumberInput
                {...fieldHintProps('pyramid-reached')}
                size="xs"
                w={140}
                min={1}
                allowDecimal={false}
                placeholder={String(run.rows[row].catches)}
                value={reached}
                onChange={setReached}
              />
            </Stack>
          ) : null}
          <Group gap="xs" grow>
            <Button
              color={achievedColor}
              leftSection={<MadeRepIcon size={16} />}
              loading={attempt.isPending && attempt.variables?.made === true}
              disabled={attempt.isPending}
              onClick={() => attempt.mutate({ base: run, made: true })}
            >
              {t('plans.pyramid.madeIt')}
            </Button>
            <Button
              variant="light"
              color={dangerColor}
              leftSection={<DroppedRepIcon size={16} />}
              loading={attempt.isPending && attempt.variables?.made === false}
              disabled={attempt.isPending}
              onClick={() => attempt.mutate({ base: run, made: false })}
            >
              {t('plans.pyramid.dropped')}
            </Button>
          </Group>
        </Stack>
      )}
      <ErrorText error={attempt.error ?? lowerNext.error} />
    </Stack>
  )
}
