import { Button, CloseButton, Group, Paper, Progress, Stack, Text, Title } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { settingsQueries, updateSettings } from '../api/settings'
import type { Settings } from '../api/types'
import { DoneIcon, TourIcon } from '../icons'
import {
  currentSubstep,
  loadTourProgress,
  onTourEvent,
  stepTargets,
  resetTourProgress,
  saveTourProgress,
  tourSteps,
  TOUR_WELCOME,
  type TourProgress,
} from '../lib/tour'
import classes from './GuidedTour.module.css'
import { useTranslation } from 'react-i18next'

const PAD = 6

/** Where the first of the selectors' elements is on screen, or null. */
function findTarget(selectors: string[]): { el: Element; rect: DOMRect } | null {
  for (const selector of selectors) {
    for (const el of document.querySelectorAll(selector)) {
      const rect = el.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) return { el, rect }
    }
  }
  return null
}

const sameRect = (a: DOMRect | null, b: DOMRect | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.top === b.top &&
    a.left === b.left &&
    a.width === b.width &&
    a.height === b.height)

/**
 * The guided tour of the app's core flow (#151) for a new account: each
 * step spotlights where it happens and explains it, and moves on once the
 * user has done it (see lib/tour). It can be ended at any time; finishing
 * or ending it marks it completed in the user's settings, which can rerun
 * it. Progress within a run is kept per device.
 */
export function GuidedTour({ userId }: { userId: string }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const settingsQuery = useQuery(settingsQueries.current())
  const [progress, setProgressState] = useState<TourProgress>(() => loadTourProgress(userId))
  const setProgress = (next: TourProgress) => {
    setProgressState(next)
    saveTourProgress(userId, next)
  }

  const complete = useMutation({
    mutationFn: () => updateSettings({ tourCompleted: true }),
    onMutate: () => {
      const settings = queryClient.getQueryData<Settings>(settingsQueries.current().queryKey)
      if (settings)
        queryClient.setQueryData(settingsQueries.current().queryKey, {
          ...settings,
          tourCompleted: true,
        })
      resetTourProgress(userId)
    },
    onSuccess: (settings) => queryClient.setQueryData(settingsQueries.current().queryKey, settings),
  })
  const end = () => {
    setProgressState({ step: TOUR_WELCOME, ctx: {} })
    complete.mutate()
  }

  const active = settingsQuery.data?.tourCompleted === false
  const step =
    progress.step >= 0 && progress.step < tourSteps.length ? tourSteps[progress.step] : null

  // A rerun (the setting cleared again) starts over at the welcome.
  const [wasActive, setWasActive] = useState(active)
  if (active !== wasActive) {
    setWasActive(active)
    if (active) setProgressState(loadTourProgress(userId))
  }

  // Advance when the user does what the step asks.
  const progressRef = useRef(progress)
  useEffect(() => {
    progressRef.current = progress
  })
  useEffect(() => {
    if (!active) return
    return onTourEvent((event) => {
      const current = progressRef.current
      const currentStep = tourSteps[current.step]
      if (!currentStep) return
      const ctx = currentStep.complete(event, current.ctx)
      if (ctx) {
        const next = { step: current.step + 1, ctx }
        progressRef.current = next
        setProgressState(next)
        saveTourProgress(userId, next)
      }
    })
  }, [active, userId])

  // Follow the step's element around: it may appear, move, or go away as
  // the page changes, so look for it a few times a second.
  const [target, setTarget] = useState<DOMRect | null>(null)
  const scrolledFor = useRef<Element | null>(null)
  useEffect(() => {
    if (!active || !step) return
    const look = () => {
      const found = findTarget(stepTargets(step, progress.ctx, pathname))
      if (found && scrolledFor.current !== found.el) {
        // Bring a newly found element into view once, then leave scrolling to the user.
        scrolledFor.current = found.el
        const { top, bottom } = found.rect
        if (top < 64 || bottom > window.innerHeight)
          found.el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
      const rect = found?.rect ?? null
      setTarget((prev) => (sameRect(prev, rect) ? prev : rect))
    }
    const first = window.requestAnimationFrame(look)
    const id = window.setInterval(look, 250)
    return () => {
      window.cancelAnimationFrame(first)
      window.clearInterval(id)
      setTarget(null)
    }
  }, [active, step, progress.ctx, pathname])

  if (!active) return null

  const cardPlacement =
    target && target.top + target.height / 2 > window.innerHeight / 2 ? classes.top : classes.bottom

  const header = (label: string) => (
    <Group justify="space-between" wrap="nowrap" gap="xs">
      <Group gap={6} wrap="nowrap">
        <TourIcon size={16} />
        <Text size="xs" c="dimmed">
          {label}
        </Text>
      </Group>
      <CloseButton size="sm" aria-label={t('help.endTheTour', 'End the tour')} onClick={end} />
    </Group>
  )

  return (
    <>
      {target ? (
        <div
          className={classes.spotlight}
          style={{
            top: target.top - PAD,
            left: target.left - PAD,
            width: target.width + 2 * PAD,
            height: target.height + 2 * PAD,
          }}
        />
      ) : null}
      <Paper
        className={`${classes.card} ${cardPlacement}`}
        shadow="lg"
        p="md"
        radius="md"
        role="dialog"
        aria-label={t('shared.guidedTour', 'Guided tour')}
      >
        {progress.step === TOUR_WELCOME ? (
          <Stack gap="xs">
            {header('Guided tour')}
            <Title order={4}>{t('help.welcomeToGoJuggle', 'Welcome to Go Juggle')}</Title>
            <Text size="sm">
              {t(
                'help.aShortTourOfThePracticeSideCreateATrick',
                'A short tour of the practice side: create a trick, add one from a list, find it, set a goal, put it on a list, and log your practice. You do each step; the tour moves on once you have. End it any time.',
              )}
            </Text>
            <Group gap="xs" justify="flex-end">
              <Button size="xs" variant="subtle" onClick={end}>
                {t('help.notNow', 'Not now')}
              </Button>
              <Button size="xs" onClick={() => setProgress({ step: 0, ctx: {} })}>
                {t('help.startTheTour', 'Start the tour')}
              </Button>
            </Group>
          </Stack>
        ) : step ? (
          <Stack gap="xs">
            {header(
              t('help.stepOfLength', 'Step {{step}} of {{length}}', {
                step: progress.step + 1,
                length: tourSteps.length,
              }),
            )}
            <Progress value={(progress.step / tourSteps.length) * 100} size="xs" />
            <Title order={5}>{step.title}</Title>
            <Text size="sm">{step.body}</Text>
            {step.substeps ? (
              <Stack gap={4} component="ol" m={0} p={0} style={{ listStyle: 'none' }}>
                {step.substeps.map((sub, i) => {
                  const at = currentSubstep(step, pathname)
                  return (
                    <Group key={sub.text} component="li" gap={6} wrap="nowrap" align="flex-start">
                      <Text size="sm" c={i < at ? 'dimmed' : undefined} w={16} ta="right">
                        {i < at ? (
                          <DoneIcon size={14} aria-label={t('common:done', 'Done')} />
                        ) : (
                          `${i + 1}.`
                        )}
                      </Text>
                      <Text
                        size="sm"
                        fw={i === at ? 600 : undefined}
                        c={i === at ? undefined : 'dimmed'}
                        aria-current={i === at ? 'step' : undefined}
                      >
                        {sub.text}
                      </Text>
                    </Group>
                  )
                })}
              </Stack>
            ) : null}
            <Group gap="xs" justify="flex-end">
              <Button
                size="xs"
                variant="subtle"
                onClick={() => setProgress({ ...progress, step: progress.step + 1 })}
              >
                {t('help.skipStep', 'Skip step')}
              </Button>
              {!target && pathname !== step.route(progress.ctx) ? (
                <Button
                  size="xs"
                  variant="light"
                  onClick={() => navigate(step.route(progress.ctx))}
                >
                  {t('help.takeMeThere', 'Take me there')}
                </Button>
              ) : null}
            </Group>
          </Stack>
        ) : (
          <Stack gap="xs">
            {header('Guided tour')}
            <Progress value={100} size="xs" />
            <Title order={5}>{t('help.thatsTheCoreOfIt', "That's the core of it")}</Title>
            <Text size="sm">
              {t(
                'help.keepLoggingAndYourRecordsAndGoalsFillIn',
                'Keep logging and your records and goals fill in as you go. The tour can be taken again from the settings on your profile.',
              )}
            </Text>
            <Group justify="flex-end">
              <Button size="xs" onClick={end}>
                {t('common:done', 'Done')}
              </Button>
            </Group>
          </Stack>
        )}
      </Paper>
    </>
  )
}
