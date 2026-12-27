import {
  ActionIcon,
  Alert,
  Anchor,
  Button,
  Group,
  Menu,
  Stack,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { OverdueIcon, PlanIcon, PlayIcon, TemplateIcon, UpNextIcon } from '../icons'
import { ErrorAlert, ErrorText } from './ErrorAlert'
import { useOnline } from '../hooks/useOnline'
import { planQueries, reschedulePlan, startPlan } from '../api/plans'
import { setSessionConstraints, updatePlanDetails } from '../api/practice'
import type { Plan } from '../api/types'
import { useActiveSession } from '../context/activeSession'
import { TrainingConstraints } from './TrainingConstraints'
import { isPlausibleDay, planIsOverdue, planTitle } from '../lib/plan'
import { sessionHref, templateHref } from '../lib/routes'
import { templateQueries } from '../api/templates'
import { invalidateConstraints, invalidateSessionEnd } from '../lib/invalidate'
import { neutralColor, overdueColor } from '../colors'
import { EntityPage } from './entity/EntityPage'
import { planModel } from './entity/models'
import { PlanEntries } from './PlanEntries'
import { SendToWatch } from './SendToWatch'
import { NewTemplateModal } from './TemplateForm'
import { StatusMark } from './StatusMark'
import { useTranslation } from 'react-i18next'
import { noun } from '../lib/noun'
import { failedText } from '../lib/translationText'

/**
 * The day a plan is for, or none for the "Up next" queue, which has no date,
 * with the button that starts the plan beside it. Dropping the date is in the
 * page's menu (`UpNextInsteadItem`).
 */
function ScheduleEditor({ plan }: { plan: Plan }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const reschedule = useMutation({
    mutationFn: (day: string | null) => reschedulePlan(plan.id, day),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: planQueries.all() })
    },
    meta: { showsError: true },
  })

  return (
    <Stack gap={4}>
      <Group gap="xs" align="flex-end">
        <TextInput
          type="date"
          size="xs"
          label={t('plans.detail.planned')}
          description={plan.scheduledFor ? undefined : t('plans.detail.unplannedQueueNext')}
          value={plan.scheduledFor ?? ''}
          // Only a plausible date is sent. A half-typed one reads as
          // empty, and empty here would quietly move the plan to the Up
          // next queue, which is what the button beside it is for; a year
          // mid-typing reads as 0002, which is a date the user never
          // picked.
          onChange={(e) => {
            const day = e.currentTarget.value
            if (isPlausibleDay(day)) reschedule.mutate(day)
          }}
          w={170}
        />
        <StartPlanButton plan={plan} />
      </Group>
      <ErrorText error={reschedule.error} />
    </Stack>
  )
}

/**
 * Where and what the session is meant to be: the same fields a logged
 * session carries, and editable for as long as it is still a plan. Each
 * saves on blur on its own, which the session patch takes as "leave the
 * other one alone".
 */
function PlanDetailsEditor({ plan }: { plan: Plan }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [location, setLocation] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: (fields: { location?: string; note?: string }) =>
      updatePlanDetails(plan.id, fields),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: planQueries.all() })
    },
    // A save that goes nowhere has to say so: the inputs keep showing what
    // was typed, so silence would read as saved.
    meta: { showsError: true },
  })

  return (
    <Stack gap="xs">
      <TextInput
        size="xs"
        label={t('common.location')}
        placeholder={t('plans.detail.gymPark')}
        value={location ?? plan.location ?? ''}
        onChange={(e) => setLocation(e.currentTarget.value)}
        onBlur={() => {
          if (location !== null && location !== (plan.location ?? '')) save.mutate({ location })
        }}
        w={220}
      />
      <Textarea
        size="xs"
        label={noun('note', 1, 'title')}
        placeholder={t('plans.detail.whatSession')}
        autosize
        minRows={2}
        value={note ?? plan.note ?? ''}
        onChange={(e) => setNote(e.currentTarget.value)}
        onBlur={() => {
          if (note !== null && note !== (plan.note ?? '')) save.mutate({ note })
        }}
      />
      <ErrorText error={save.error} />
    </Stack>
  )
}

/** Says a plan's scheduled day has passed unused. */
export function OverdueMark() {
  const { t } = useTranslation()
  return (
    <StatusMark icon={OverdueIcon} color={overdueColor} tooltip={t('plans.detail.dayPassedPlan')}>
      {t('plans.detail.overdue')}
    </StatusMark>
  )
}

/**
 * Runs the plan: it becomes the active session, keeping its id and its entries.
 * `compact` is a light icon, for a row in a list that links to the plan's page.
 */
export function StartPlanButton({ plan, compact = false }: { plan: Plan; compact?: boolean }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const running = useActiveSession().session
  const online = useOnline()
  const start = useMutation({
    mutationFn: () => startPlan(plan.id, new Date().toISOString()),
    meta: { errorTitle: failedText('start', t('practice.theSession')) },
    onSuccess: (session) => {
      queryClient.invalidateQueries({ queryKey: planQueries.all() })
      invalidateSessionEnd(queryClient)
      navigate(sessionHref(session.id))
    },
  })

  const blocked = running || !online
  const props = {
    // data-disabled rather than disabled: a disabled button gets no hover, so
    // the tooltip explaining why would never show.
    'data-disabled': blocked ? true : undefined,
    'aria-disabled': blocked ? true : undefined,
    onClick: () => {
      if (!blocked) start.mutate()
    },
    loading: start.isPending,
  }

  return (
    <Tooltip
      label={
        !online
          ? t('plans.detail.needsConnection')
          : running
            ? t('plans.detail.endRunningSession')
            : t('plans.detail.startPractisingPlan')
      }
    >
      {compact ? (
        // Named for its plan: a list holds one of these on every row.
        <ActionIcon
          variant="light"
          aria-label={t('plans.detail.startPlanTitle', {
            planTitle: planTitle(plan),
          })}
          {...props}
        >
          <PlayIcon size={16} />
        </ActionIcon>
      ) : (
        <Button size="xs" leftSection={<PlayIcon size={14} />} {...props}>
          {t('common.startSession')}
        </Button>
      )}
    </Tooltip>
  )
}

/** The routine a plan was stamped from, as a link back to it; nothing for a plan made by hand. */
function PlanTemplateLink({ templateId }: { templateId: string | null }) {
  const { t } = useTranslation()
  const templateQuery = useQuery({
    ...templateQueries.detail(templateId ?? ''),
    enabled: templateId !== null,
  })
  const template = templateQuery.data
  if (!templateId || !template) return null
  return (
    <Group gap={4}>
      <TemplateIcon size={14} aria-hidden />
      <Text size="xs" c="dimmed">
        {t('plans.detail.routine')}
      </Text>
      <Anchor component={Link} to={templateHref(templateId)} size="xs">
        {template.name}
      </Anchor>
    </Group>
  )
}

/** The page menu's item that drops a plan's date: the whole plan goes back to the Up next queue. */
function UpNextInsteadItem({ plan }: { plan: Plan }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const reschedule = useMutation({
    mutationFn: () => reschedulePlan(plan.id, null),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: planQueries.all() }),
    meta: {
      errorTitle: failedText('moveToUpNext', t('plans.detail.thePlan')),
    },
  })
  return (
    <Menu.Item
      leftSection={<UpNextIcon size={14} />}
      // Held open while it runs, as the same action on a plan's entries is.
      closeMenuOnClick={false}
      disabled={reschedule.isPending}
      onClick={() => reschedule.mutate()}
    >
      {reschedule.isPending ? t('plans.moving') : t('plans.moveNext')}
    </Menu.Item>
  )
}

/**
 * A plan's page: the day it is for, what it asks of the session, and the
 * button that starts it. A plan is a practice session that has not
 * started, so starting it keeps its id and its entries: what was planned
 * is what gets logged against.
 */
export function PlanDetail({ planId, onDeleted }: { planId: string; onDeleted: () => void }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const plansQuery = useQuery(planQueries.list())
  const plan = plansQuery.data?.find((p) => p.id === planId)
  const [saving, setSaving] = useState(false)

  return (
    <EntityPage
      model={planModel}
      query={{ data: plan, isLoading: plansQuery.isLoading, error: plansQuery.error }}
      onDeleted={onDeleted}
      title={planTitle}
      icon={(p) => (p.scheduledFor === null ? <UpNextIcon size={18} /> : <PlanIcon size={18} />)}
      badges={(p) => (planIsOverdue(p) ? <OverdueMark /> : null)}
      menuItems={(p) => (
        <>
          {p.scheduledFor ? <UpNextInsteadItem plan={p} /> : null}
          <Menu.Item leftSection={<TemplateIcon size={14} />} onClick={() => setSaving(true)}>
            {t('common.saveRoutine')}
          </Menu.Item>
        </>
      )}
      deleteNote={(p) => t('plans.detail.titleEverythingNothing', { planTitle: planTitle(p) })}
      renderError={(error) => (
        <ErrorAlert error={error} title={failedText('load', t('plans.detail.yourPlans'))} />
      )}
      notFound={
        <Alert color={neutralColor} title={t('plans.detail.notWaiting')}>
          <Stack gap="xs" align="flex-start">
            <Text size="sm">{t('plans.detail.eitherStartedDeleted')}</Text>
            <Anchor component={Link} to={sessionHref(planId)} size="sm">
              {t('plans.detail.openSession')}
            </Anchor>
          </Stack>
        </Alert>
      }
    >
      {(p) => (
        <>
          <PlanTemplateLink templateId={p.templateId} />
          <ScheduleEditor plan={p} />
          <SendToWatch planId={p.id} />
          <PlanDetailsEditor key={p.updatedAt} plan={p} />
          <PlanEntries
            sessionId={p.id}
            withProgress={false}
            constraints={p.constraints}
            constraintsControl={
              <TrainingConstraints
                value={p.constraints}
                onSave={async (constraints) => {
                  await setSessionConstraints(p.id, constraints)
                  invalidateConstraints(queryClient)
                }}
              />
            }
          />
          <NewTemplateModal
            opened={saving}
            onClose={() => setSaving(false)}
            fromSessionId={p.id}
            title={t('plans.saveAsRoutine', { noun: noun('plan') })}
          />
        </>
      )}
    </EntityPage>
  )
}
