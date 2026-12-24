import { lowercaseFirst } from '../lib/translationText'
import { Button, Group, Stack, Text, Tooltip, UnstyledButton } from '@mantine/core'
import { DoneIcon } from '../icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { criterionQueries } from '../api/criteria'
import { logPractice, practiceQueries } from '../api/practice'
import { useActiveSession } from '../context/activeSession'
import type { Metric } from '../api/types'
import { barSummary } from '../lib/bar'
import { isOneSided, type HandSide } from '../lib/handSide'
import { invalidatePracticeData } from '../lib/invalidate'
import { HandSidePicker } from './HandSide'
import { PropPicker } from './PropPicker'
import { usePickerSize } from '../hooks/usePickerSize'
import type { PropKind } from '../lib/props'
import { MetricValueInput, SecondReadingInput } from './MetricValueInput'
import { TrickPicker } from './TrickPicker'
import { uuidv7 } from '../lib/uuid'
import { dangerColor } from '../colors'
import { ALL_TRICKS_LIMIT, trickQueries } from '../api/tricks'
import { errorMessage } from '../api/auth'
import { useTranslation } from 'react-i18next'

/** A request for the log form to take up a trick; a new `request` number asks again. */
export interface LogPrefill {
  trickId: string
  request: number
}

interface LogPracticeFormProps {
  /** Fixes the trick (e.g. opened from a trick's detail page). Omit to show a trick picker. */
  trickId?: string
  /**
   * The fixed trick's siteswap, so a one-sided pattern offers a side. A
   * picked trick's is looked up.
   */
  siteswap?: string | null
  /**
   * Attaches the log to a session (e.g. opened from a session's detail
   * page). Without one, logs go into the running session, if any; null
   * keeps the log out of every session, as a backdated one must be.
   */
  sessionId?: string | null
  onLogged?: () => void
  /** When the logs are dated, as an ISO time; now by default. */
  performedAt?: string
  /**
   * Asks the form to take up a trick from elsewhere on the page: it is
   * picked, the form scrolls into view and the cursor goes in the value
   * field. A new `request` number asks again, even for the same trick.
   */
  prefill?: LogPrefill
  /**
   * What the logs are juggled with, when the page keeps it (the trick
   * page's records follow it), with `onPropChange`. Omit both for the form
   * to keep its own, starting from the trick's prop.
   */
  prop?: PropKind | null
  onPropChange?: (prop: PropKind) => void
}

/**
 * The primary "log a practice attempt" flow: as few fields as the hybrid-
 * grain model allows for the common case. Always creates a single
 * observation (attempts=1) -- entering pre-aggregated summaries isn't a UI
 * flow here. Each metric asks for one numeric value, stored as
 * sum=max=min since n=1 means they're all the same reading.
 */
export function LogPracticeForm({
  trickId: fixedTrickId,
  siteswap: fixedSiteswap,
  sessionId: givenSessionId,
  onLogged,
  performedAt,
  prefill,
  prop: givenProp,
  onPropChange,
}: LogPracticeFormProps) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const running = useActiveSession()
  // A forgotten session takes no new logs: it's asked about instead.
  const sessionId =
    givenSessionId === null
      ? undefined
      : (givenSessionId ?? (running.forgotten ? undefined : running.session?.id))
  const [trickId, setTrickId] = useState(fixedTrickId ?? '')
  const root = useRef<HTMLDivElement>(null)
  // The metric the user picked by hand, if they did. Until then the
  // trick's own bar chooses it: a log in the metric the bar reads is what
  // ticks a plan entry off and what the review grade is read from, so
  // offering that one by default saves noticing the toggle at all.
  const [chosenMetric, setChosenMetric] = useState<Metric | null>(null)
  const [value, setValue] = useState<number | ''>('')
  // The same run measured the other way too, once the user asks for
  // the second field: entering both is what tells us their own catches
  // per minute for this trick (#203). null means the field is not open.
  const [second, setSecond] = useState<number | '' | null>(null)
  // Kept between logs: several in a row are usually on the same side.
  const [side, setSide] = useState<HandSide | ''>('')
  // The prop picked here, until another trick is picked.
  const [ownProp, setOwnProp] = useState<PropKind | null>(null)
  // Shares its cache with the trick picker.
  const tricksQuery = useQuery({
    ...trickQueries.leastRecent(ALL_TRICKS_LIMIT),
    enabled: fixedSiteswap === undefined,
  })
  const libraryTrick = tricksQuery.data?.find((s) => s.trick.id === trickId)?.trick
  // A fixed trick is fetched too, for its prop: its page has it cached.
  const selectedTrick = useQuery({
    ...trickQueries.detail(trickId),
    enabled: trickId !== '' && !libraryTrick,
  }).data
  const trick = libraryTrick ?? selectedTrick
  const siteswap = fixedSiteswap !== undefined ? fixedSiteswap : trick?.siteswap
  const oneSided = isOneSided(siteswap)
  // A log that does not say its prop counts as the trick's, so only
  // another prop is stored on it.
  const trickProp = trick?.prop ?? null
  const prop = givenProp !== undefined ? givenProp : (ownProp ?? trickProp)
  const pickProp = onPropChange ?? setOwnProp
  const size = usePickerSize()
  // Every bar the user has set, in one cached query shared by all the
  // forms on a page, rather than a request per trick shown.
  const criteriaQuery = useQuery(criterionQueries.list())
  const criterion = criteriaQuery.data?.find((c) => c.trickId === trickId)
  const metric = chosenMetric ?? criterion?.bar.metric ?? 'catches'
  // A bar reads one metric, so a log in the other one is not measured
  // against it: neither the plan entry nor the review grade sees it.
  const unread = criterion && criterion.bar.metric !== metric ? criterion.bar : null

  const otherMetric: Metric = metric === 'catches' ? 'duration' : 'catches'

  const mutation = useMutation({
    meta: { tourEvent: 'practice-logged' },
    mutationFn: async ({ trickId, sessionId }: { trickId: string; sessionId?: string }) => {
      const at = performedAt ?? new Date().toISOString()
      const bothWays = second !== null && second !== ''
      // A run measured both ways is one catches log carrying its time,
      // whichever of the two was typed first.
      const catches = metric === 'catches' ? Number(value) : bothWays ? Number(second) : null
      const seconds = metric === 'duration' ? Number(value) : bothWays ? Number(second) : null
      const [logMetric, logValue]: [Metric, number] =
        catches != null ? ['catches', catches] : ['duration', seconds!]
      return logPractice({
        id: uuidv7(),
        trickId,
        sessionId,
        metric: logMetric,
        attempts: 1,
        sumValue: logValue,
        maxValue: logValue,
        minValue: logValue,
        performedAt: at,
        side: oneSided && side ? side : undefined,
        prop: prop && prop !== trickProp ? prop : undefined,
        durationSeconds: catches != null && seconds != null ? seconds : undefined,
      })
    },
    onSuccess: (_, { trickId, sessionId }) => {
      setValue('')
      if (second !== null) setSecond('')
      invalidatePracticeData(queryClient, trickId)
      if (sessionId)
        queryClient.invalidateQueries({ queryKey: practiceQueries.sessionLogs(sessionId).queryKey })
      onLogged?.()
    },
  })

  const canSubmit = trickId !== '' && value !== ''

  // A trick asked for elsewhere on the page is picked as the request arrives.
  const request = prefill?.request
  const [seenRequest, setSeenRequest] = useState(request)
  if (prefill && request !== seenRequest) {
    setSeenRequest(request)
    setTrickId(prefill.trickId)
    // Another trick has another bar and prop, so they get to pick again.
    setChosenMetric(null)
    setOwnProp(null)
  }
  // Then, once it has rendered, the form comes into view with the cursor in
  // the value field.
  useEffect(() => {
    if (request === undefined) return
    const frame = requestAnimationFrame(() => {
      const box = root.current
      box?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      box?.querySelector<HTMLInputElement>('[data-log-value] input:not([type=radio])')?.focus({
        preventScroll: true,
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [request])

  return (
    <Stack gap="xs" ref={root}>
      {fixedTrickId ? null : (
        <TrickPicker
          value={trickId}
          constraints={sessionId === running.session?.id ? running.session?.constraints : undefined}
          onChange={(id) => {
            setTrickId(id)
            // Another trick has another bar and prop, so they get to pick again.
            setChosenMetric(null)
            setOwnProp(null)
          }}
        />
      )}
      {/* A form, so Enter in a value field logs it as the button does. */}
      <Group
        component="form"
        gap="xs"
        wrap="wrap"
        onSubmit={(event: FormEvent) => {
          event.preventDefault()
          if (canSubmit && !mutation.isPending) mutation.mutate({ trickId, sessionId })
        }}
      >
        <MetricValueInput
          metric={metric}
          onMetricChange={setChosenMetric}
          value={value}
          onValueChange={setValue}
          siteswap={siteswap ?? null}
          size={size}
        />
        {/* The other reading is only offered once the first is in: until
            then it is one more thing to read past. */}
        {second === null ? (
          value === '' ? null : (
            <Tooltip
              label={t('practice.logPractice.measureRunVal', {
                val:
                  otherMetric === 'duration'
                    ? t('practice.logPractice.duration')
                    : lowercaseFirst(t('common.catches')),
              })}
            >
              <UnstyledButton
                fz="xs"
                c="dimmed"
                onClick={() => setSecond('')}
                aria-label={t('practice.logPractice.logOtherMetric', {
                  otherMetric,
                })}
              >
                +{' '}
                {otherMetric === 'duration'
                  ? lowercaseFirst(t('common.time'))
                  : lowercaseFirst(t('common.catches'))}
              </UnstyledButton>
            </Tooltip>
          )
        ) : (
          <SecondReadingInput
            metric={otherMetric}
            value={second}
            onValueChange={setSecond}
            onRemove={() => setSecond(null)}
            siteswap={siteswap ?? null}
            size={size}
          />
        )}
        {oneSided ? <HandSidePicker value={side} onChange={setSide} /> : null}
        <PropPicker value={prop} onChange={pickProp} />
        <Button
          type="submit"
          size={size}
          leftSection={<DoneIcon size={14} />}
          loading={mutation.isPending}
          disabled={!canSubmit}
        >
          {t('common.log')}
        </Button>
      </Group>
      {unread ? (
        <Text size="xs" c="dimmed">
          {t('practice.logPractice.tricksBarLog', {
            bar: barSummary(unread),
          })}
        </Text>
      ) : null}
      {mutation.isError ? (
        <Text size="xs" c={dangerColor}>
          {errorMessage(mutation.error)}
        </Text>
      ) : null}
    </Stack>
  )
}
