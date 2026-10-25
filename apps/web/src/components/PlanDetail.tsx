import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Button,
  Group,
  Loader,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BackIcon, DeleteIcon, PlanIcon, PlayIcon, TemplateIcon, UpNextIcon } from '../icons'
import { errorMessage } from '../api/auth'
import { deletePlan, planQueries, reschedulePlan, startPlan } from '../api/plans'
import { setSessionConstraints, updatePracticeSession } from '../api/practice'
import type { Plan } from '../api/types'
import { useActiveSession } from '../context/activeSession'
import { TrainingConstraints } from './TrainingConstraints'
import { isPlausibleDay, planIsOverdue, planTitle } from '../lib/plan'
import { sessionHref, templateHref } from '../lib/routes'
import { templateQueries } from '../api/templates'
import { invalidateConstraints, invalidateSessionEnd } from '../lib/invalidate'
import { dangerColor, neutralColor, overdueColor, plannedColor } from '../colors'
import { DeleteConfirmModal } from './DeleteConfirmModal'
import { PlanEntries } from './PlanEntries'
import { NewTemplateModal } from './TemplateForm'

/** The day a plan is for, or none for the "Up next" queue, which has no date. */
function ScheduleEditor({ plan }: { plan: Plan }) {
  const queryClient = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  const reschedule = useMutation({
    mutationFn: (day: string | null) => reschedulePlan(plan.id, day),
    onSuccess: () => {
      setError(null)
      queryClient.invalidateQueries({ queryKey: planQueries.all() })
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  return (
    <Stack gap={4}>
      <Group gap="xs" align="flex-end">
        <TextInput
          type="date"
          size="xs"
          label="Planned for"
          description={plan.scheduledFor ? undefined : 'Unplanned: the queue for your next session'}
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
        {plan.scheduledFor ? (
          <Tooltip label="Drop the date: the plan goes back to the Up next queue">
            <Button
              size="xs"
              variant="subtle"
              color={neutralColor}
              leftSection={<UpNextIcon size={14} />}
              onClick={() => reschedule.mutate(null)}
              loading={reschedule.isPending}
            >
              Up next instead
            </Button>
          </Tooltip>
        ) : null}
      </Group>
      {error ? (
        <Text size="xs" c={dangerColor}>
          {error}
        </Text>
      ) : null}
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
  const queryClient = useQueryClient()
  const [location, setLocation] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: (fields: { location?: string; note?: string }) =>
      updatePracticeSession(plan.id, fields),
    onSuccess: () => {
      setError(null)
      queryClient.invalidateQueries({ queryKey: planQueries.all() })
    },
    // A save that goes nowhere has to say so: the inputs keep showing what
    // was typed, so silence would read as saved.
    onError: async (err) => setError(await errorMessage(err)),
  })

  return (
    <Stack gap="xs">
      <TextInput
        size="xs"
        label="Location"
        placeholder="The gym, the park, ..."
        value={location ?? plan.location ?? ''}
        onChange={(e) => setLocation(e.currentTarget.value)}
        onBlur={() => {
          if (location !== null && location !== (plan.location ?? '')) save.mutate({ location })
        }}
        w={220}
      />
      <Textarea
        size="xs"
        label="Note"
        placeholder="What this session is for"
        autosize
        minRows={2}
        value={note ?? plan.note ?? ''}
        onChange={(e) => setNote(e.currentTarget.value)}
        onBlur={() => {
          if (note !== null && note !== (plan.note ?? '')) save.mutate({ note })
        }}
      />
      {error ? (
        <Text size="xs" c={dangerColor}>
          {error}
        </Text>
      ) : null}
    </Stack>
  )
}

/** Runs the plan: it becomes the active session, keeping its id and its entries. */
export function StartPlanButton({ plan }: { plan: Plan }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const running = useActiveSession().session
  const [error, setError] = useState<string | null>(null)
  const start = useMutation({
    mutationFn: () => startPlan(plan.id, new Date().toISOString()),
    onSuccess: (session) => {
      setError(null)
      queryClient.invalidateQueries({ queryKey: planQueries.all() })
      invalidateSessionEnd(queryClient)
      navigate(sessionHref(session.id))
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  return (
    <Stack gap={2} align="flex-end">
      <Tooltip
        label={running ? 'End your running session first' : 'Start practising this plan now'}
      >
        <Button
          size="xs"
          leftSection={<PlayIcon size={14} />}
          // data-disabled rather than disabled: a disabled button gets no
          // hover, so the tooltip explaining why would never show.
          data-disabled={running ? true : undefined}
          onClick={() => {
            if (!running) start.mutate()
          }}
          loading={start.isPending}
        >
          Start session
        </Button>
      </Tooltip>
      {error ? (
        <Text size="xs" c={dangerColor}>
          {error}
        </Text>
      ) : null}
    </Stack>
  )
}

/** The routine a plan was stamped from, as a link back to it; nothing for a plan made by hand. */
function PlanTemplateLink({ templateId }: { templateId: string | null }) {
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
        From the routine
      </Text>
      <Anchor component={Link} to={templateHref(templateId)} size="xs">
        {template.name}
      </Anchor>
    </Group>
  )
}

/**
 * A plan's page: the day it is for, what it asks of the session, and the
 * button that starts it. A plan is a practice session that has not
 * started, so starting it keeps its id and its entries: what was planned
 * is what gets logged against (docs/adr/0002).
 */
export function PlanDetail({
  planId,
  onBack,
  onDeleted,
}: {
  planId: string
  onBack: () => void
  onDeleted: () => void
}) {
  const queryClient = useQueryClient()
  const plansQuery = useQuery(planQueries.list())
  const plan = plansQuery.data?.find((p) => p.id === planId)
  const [confirming, setConfirming] = useState(false)
  const [saving, setSaving] = useState(false)

  const remove = async () => {
    await deletePlan(planId)
    queryClient.invalidateQueries({ queryKey: planQueries.all() })
    onDeleted()
  }

  if (plansQuery.isLoading) return <Loader />

  return (
    <Stack gap="md">
      <Group justify="space-between" wrap="nowrap">
        <Group gap="xs" wrap="nowrap">
          <ActionIcon aria-label="Back" onClick={onBack}>
            <BackIcon size={16} />
          </ActionIcon>
          {plan?.scheduledFor === null ? <UpNextIcon size={18} /> : <PlanIcon size={18} />}
          <Title order={4}>{plan ? planTitle(plan) : 'Plan'}</Title>
          {plan && planIsOverdue(plan) ? (
            <Badge size="sm" color={overdueColor}>
              Overdue
            </Badge>
          ) : plan ? (
            <Badge size="sm" color={plannedColor}>
              Planned
            </Badge>
          ) : null}
        </Group>
        {plan ? (
          <Group gap="xs" wrap="nowrap">
            <Button
              size="xs"
              variant="subtle"
              leftSection={<TemplateIcon size={14} />}
              onClick={() => setSaving(true)}
            >
              Save as routine
            </Button>
            <StartPlanButton plan={plan} />
            <Tooltip label="Delete this plan">
              <ActionIcon
                color={dangerColor}
                aria-label="Delete plan"
                onClick={() => setConfirming(true)}
              >
                <DeleteIcon size={16} />
              </ActionIcon>
            </Tooltip>
          </Group>
        ) : null}
      </Group>

      {plansQuery.error ? (
        <Alert color={dangerColor} title="Unable to load your plans">
          {(plansQuery.error as Error).message}
        </Alert>
      ) : null}

      {!plan && !plansQuery.isLoading && !plansQuery.error ? (
        <Alert color={neutralColor} title="This plan is not waiting any more">
          <Stack gap="xs" align="flex-start">
            <Text size="sm">
              It has either started or been deleted. A plan that started is a session.
            </Text>
            <Anchor component={Link} to={sessionHref(planId)} size="sm">
              Open it as a session
            </Anchor>
          </Stack>
        </Alert>
      ) : null}

      {plan ? (
        <>
          <PlanTemplateLink templateId={plan.templateId} />
          <ScheduleEditor plan={plan} />
          <PlanDetailsEditor key={plan.updatedAt} plan={plan} />
          <TrainingConstraints
            value={plan.constraints}
            onSave={async (constraints) => {
              await setSessionConstraints(plan.id, constraints)
              invalidateConstraints(queryClient)
            }}
          />
          <PlanEntries sessionId={plan.id} constraints={plan.constraints} />
          <NewTemplateModal
            opened={saving}
            onClose={() => setSaving(false)}
            fromSessionId={plan.id}
            title="Save this plan as a routine"
          />
          <DeleteConfirmModal
            opened={confirming}
            onClose={() => setConfirming(false)}
            what="this plan"
            onConfirm={remove}
          >
            <Text size="sm">
              {planTitle(plan)}, with everything on it. Nothing has been logged against it.
            </Text>
          </DeleteConfirmModal>
        </>
      ) : null}
    </Stack>
  )
}
