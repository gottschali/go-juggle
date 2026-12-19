import { Button, Group, Modal, NumberInput, Select, Stack, Switch, TextInput } from '@mantine/core'
import { useState } from 'react'
import { ErrorAlert } from './ErrorAlert'
import type { UpdateGoalInput } from '../api/goals'
import type { Goal, GoalStat } from '../api/types'
import { milestoneColor } from '../colors'
import { MilestoneIcon } from '../icons'
import { isStatGoal, MAX_GOAL_DESCRIPTION } from '../lib/goals'
import type { PropKind } from '../lib/props'
import { PropSelect } from './PropPicker'
import { DurationInput } from './DurationInput'
import { useEntityActions } from './entity/model'
import { goalModel } from './entity/models'
import { useTranslation } from 'react-i18next'
import { noun } from '../lib/noun'
import { failedText } from '../lib/translationText'

/** How many milestones not yet achieved the server allows at once. */
export const MAX_OPEN_MILESTONES = 5

/**
 * Edits one goal: a stat goal's stat, target and prop, or a custom goal's
 * text, and whether it is a milestone. The milestone switch lives only
 * here, so goals don't become milestones by accident. The metric, the
 * hand, the list and the deadline stay as they are.
 */
export function EditGoalModal({
  goal,
  opened,
  onClose,
}: {
  goal: Goal
  opened: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const stat = isStatGoal(goal) ? goal : null
  const [goalStat, setGoalStat] = useState<GoalStat>(stat?.stat ?? 'best')
  const [target, setTarget] = useState<number | ''>(stat?.target ?? '')
  const [description, setDescription] = useState(goal.description ?? '')
  const [milestone, setMilestone] = useState(goal.milestone)
  const [prop, setProp] = useState<PropKind | null>(goal.prop)

  const { save } = useEntityActions(goalModel, goal.id)
  const submit = () => {
    const keep = {
      deadline: goal.deadline ?? undefined,
      windowSessions: goal.windowSessions ?? undefined,
      milestone,
    }
    const input: UpdateGoalInput = stat
      ? { ...keep, stat: goalStat, target: Number(target), prop: prop ?? undefined }
      : { ...keep, description: description.trim() }
    save.mutate(input, { onSuccess: onClose })
  }

  const ready = stat ? target !== '' && Number(target) > 0 : description.trim() !== ''
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t('common.editNoun', { noun: noun('goal', 1) })}
      size="sm"
    >
      <Stack gap="xs">
        {stat ? (
          <Group gap="xs" align="flex-end" wrap="nowrap">
            <Select
              label={noun('statistic', 1, 'title')}
              size="xs"
              value={goalStat}
              onChange={(v) => setGoalStat((v ?? 'best') as GoalStat)}
              data={[
                { value: 'best', label: t('common.best') },
                { value: 'mean', label: t('common.mean') },
                { value: 'total', label: t('common.total') },
              ]}
              w={110}
            />
            {stat.metric === 'duration' ? (
              <DurationInput
                value={target}
                onChange={setTarget}
                label={t('common.target')}
                size="xs"
              />
            ) : (
              <NumberInput
                size="xs"
                label={t('goals.targetCatches')}
                min={1}
                value={target}
                onChange={(v) => setTarget(v === '' ? '' : Number(v))}
                style={{ flex: 1 }}
              />
            )}
          </Group>
        ) : (
          <TextInput
            size="xs"
            label={noun('goal', 1, 'title')}
            value={description}
            maxLength={MAX_GOAL_DESCRIPTION}
            onChange={(e) => setDescription(e.currentTarget.value)}
          />
        )}
        {stat ? (
          <PropSelect
            value={prop}
            onChange={setProp}
            placeholder={t('practice.bar.anyProp')}
            size="xs"
          />
        ) : null}
        <Switch
          checked={milestone}
          onChange={(e) => setMilestone(e.currentTarget.checked)}
          label={
            <Group gap={4} wrap="nowrap">
              <MilestoneIcon size={14} color={milestoneColor} aria-hidden />
              {t('common.milestone')}
            </Group>
          }
          description={t('goals.mattersMuch', { MAX_OPEN_MILESTONES })}
        />
        <ErrorAlert error={save.error} title={failedText('save')} compact />
        <Group gap="xs" justify="flex-end">
          <Button size="xs" variant="subtle" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button size="xs" onClick={submit} loading={save.isPending} disabled={!ready}>
            {t('common.save')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
