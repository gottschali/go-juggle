import {
  Button,
  Collapse,
  Group,
  Modal,
  NumberInput,
  Slider,
  Stack,
  Switch,
  Text,
} from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { logPractice } from '../api/practice'
import { planQueries, setPlanEntryPyramid } from '../api/plans'
import type { PlanEntry, Trick } from '../api/types'
import { dangerColor, neutralColor } from '../colors'
import { usePyramidBasis } from '../hooks/usePyramidBasis'
import { DropdownIcon } from '../icons'
import { fieldHintProps } from '../lib/fieldHint'
import { invalidatePracticeData } from '../lib/invalidate'
import {
  generatePyramid,
  pyramidLimits,
  pyramidSettings,
  storedSettings,
  type PyramidRunState,
  type PyramidSettings,
} from '../lib/pyramid'
import { uuidv7 } from '../lib/uuid'
import { ErrorText } from './ErrorAlert'
import { FieldLabel } from './FieldLabel'
import { HelpLink } from './HelpLink'
import { PyramidRows } from './PyramidRows'

/**
 * Asks for a best when the trick has none logged, and logs it, so the rows
 * can be laid out and the log stays the record of it.
 */
export function PyramidBestInput({ trick }: { trick: Trick }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [value, setValue] = useState<string | number>('')
  const save = useMutation({
    mutationFn: () => {
      const catches = Number(value)
      return logPractice({
        id: uuidv7(),
        trickId: trick.id,
        metric: 'catches',
        attempts: 1,
        sumValue: catches,
        maxValue: catches,
        minValue: catches,
        performedAt: new Date().toISOString(),
      })
    },
    onSuccess: () => invalidatePracticeData(queryClient, trick.id),
    meta: { showsError: true },
  })
  return (
    <Stack gap={4}>
      <Text size="sm">{t('plans.pyramid.noBest')}</Text>
      <Group gap="xs" align="flex-end">
        <NumberInput
          size="xs"
          w={120}
          min={1}
          allowDecimal={false}
          aria-label={t('plans.pyramid.best')}
          value={value}
          onChange={setValue}
        />
        <Button
          size="xs"
          disabled={!(Number(value) >= 1)}
          loading={save.isPending}
          onClick={() => save.mutate()}
        >
          {t('plans.pyramid.logBest')}
        </Button>
      </Group>
      <ErrorText error={save.error} />
    </Stack>
  )
}

function SettingSlider({
  id,
  label,
  hint,
  value,
  limits,
  onChange,
}: {
  id: string
  label: string
  hint: string
  value: number
  limits: { min: number; max: number }
  onChange: (v: number) => void
}) {
  const { t } = useTranslation()
  return (
    <Stack gap={2}>
      <FieldLabel
        fieldId={id}
        label={label}
        hint={hint}
        hintLabel={t('plans.pyramid.aboutSetting')}
      />
      <Slider
        {...fieldHintProps(id)}
        min={limits.min}
        max={limits.max}
        step={5}
        value={value}
        onChange={onChange}
        label={null}
      />
    </Stack>
  )
}

/**
 * Sets a trick entry up to be practised as a pyramid, or changes or removes
 * its pyramid: a preview of the rows from the trick's props and best, and
 * the expert settings one step away. Opened from the entry's menu; the run
 * itself is PyramidPanel.
 */
export function PyramidSetupModal({
  entry,
  sessionId,
  onClose,
}: {
  entry: PlanEntry
  sessionId: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const trick = entry.trick
  const { props, best } = usePyramidBasis(trick)
  const [settings, setSettings] = useState<Required<PyramidSettings>>(() =>
    pyramidSettings(entry.pyramid),
  )
  const [expert, setExpert] = useState(false)
  const set = <K extends keyof PyramidSettings>(key: K, value: Required<PyramidSettings>[K]) =>
    setSettings((s) => ({ ...s, [key]: value }))

  const save = useMutation({
    mutationFn: (next: PyramidSettings | null) => setPlanEntryPyramid(entry.id, next),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: planQueries.entries(sessionId).queryKey })
      onClose()
    },
    meta: { showsError: true },
  })

  const preview: PyramidRunState | null =
    best === null
      ? null
      : { rows: generatePyramid(props, best, settings), strict: settings.strictDrops, result: [] }

  return (
    <Modal
      opened
      onClose={onClose}
      size="sm"
      title={
        <Group gap={6}>
          {entry.pyramid ? t('plans.pyramid.change') : t('plans.pyramid.setUp')}
          <HelpLink topic="pyramid" label={t('plans.pyramid.title')} />
        </Group>
      }
    >
      <Stack gap="sm">
        {preview ? (
          <PyramidRows run={preview} />
        ) : trick ? (
          <PyramidBestInput trick={trick} />
        ) : null}

        <Button
          variant="subtle"
          color={neutralColor}
          size="compact-sm"
          rightSection={<DropdownIcon size={14} />}
          onClick={() => setExpert((e) => !e)}
          aria-expanded={expert}
          style={{ alignSelf: 'flex-start' }}
        >
          {t('plans.pyramid.expert')}
        </Button>
        <Collapse expanded={expert}>
          <Stack gap="sm">
            <SettingSlider
              id="pyramid-start"
              label={t('plans.pyramid.startPercent', { value: settings.startPercent })}
              hint={t('plans.pyramid.startHint')}
              value={settings.startPercent}
              limits={pyramidLimits.startPercent}
              onChange={(v) => set('startPercent', v)}
            />
            <SettingSlider
              id="pyramid-improvement"
              label={t('plans.pyramid.improvement', { value: settings.improvementPercent })}
              hint={t('plans.pyramid.improvementHint')}
              value={settings.improvementPercent}
              limits={pyramidLimits.improvementPercent}
              onChange={(v) => set('improvementPercent', v)}
            />
            <SettingSlider
              id="pyramid-accuracy"
              label={t('plans.pyramid.accuracy', { value: settings.targetAccuracy })}
              hint={t('plans.pyramid.accuracyHint')}
              value={settings.targetAccuracy}
              limits={pyramidLimits.targetAccuracy}
              onChange={(v) => set('targetAccuracy', v)}
            />
            <Switch
              size="sm"
              label={t('plans.pyramid.roundToProps')}
              checked={settings.roundToProps}
              onChange={(e) => set('roundToProps', e.currentTarget.checked)}
            />
            <Switch
              size="sm"
              label={t('plans.pyramid.strictDrops')}
              description={t('plans.pyramid.strictHint')}
              checked={settings.strictDrops}
              onChange={(e) => set('strictDrops', e.currentTarget.checked)}
            />
          </Stack>
        </Collapse>

        <ErrorText error={save.error} />
        <Group justify="space-between">
          {entry.pyramid ? (
            <Button
              variant="subtle"
              color={dangerColor}
              onClick={() => save.mutate(null)}
              loading={save.isPending && save.variables === null}
            >
              {t('plans.pyramid.remove')}
            </Button>
          ) : (
            <span />
          )}
          <Button
            onClick={() => save.mutate(storedSettings(settings))}
            loading={save.isPending && save.variables !== null}
          >
            {t('common.save')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
