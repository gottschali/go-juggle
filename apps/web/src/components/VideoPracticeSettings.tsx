import {
  Divider,
  Group,
  Kbd,
  Progress,
  SegmentedControl,
  Slider,
  Stack,
  Switch,
  Text,
} from '@mantine/core'
import type { Camera, Practice } from '../lib/practice/usePractice'
import { keepHint, shortcutsFor } from '../lib/practice/shortcuts'
import { clockWhole, span } from '../lib/practice/format'
import { fieldHintProps } from '../lib/fieldHint'
import { FieldLabel } from './FieldLabel'
import { useTranslation } from 'react-i18next'

const KEEP_CHOICES = { desktop: [60, 120, 300, 600], phone: [60, 120, 300] }

/** The front or back camera, chosen before the camera starts. */
export function CameraChoice({
  camera,
  onChange,
}: {
  camera: Camera
  onChange: (camera: Camera) => void
}) {
  const { t } = useTranslation()
  return (
    <div>
      <FieldLabel
        fieldId="practice-camera"
        label={t('video.settings.camera')}
        hintLabel={t('video.settings.aboutTheCamera')}
        hint={
          camera === 'front'
            ? t('video.settings.seeScreenWhile')
            : t('video.settings.sharperCannotSee')
        }
      />
      <SegmentedControl
        fullWidth
        {...fieldHintProps('practice-camera')}
        value={camera}
        onChange={(value) => onChange(value as Camera)}
        data={[
          { value: 'front', label: t('video.settings.front') },
          { value: 'back', label: t('common.back') },
        ]}
      />
    </div>
  )
}

/** The buffer's fill while the camera is on: "1:24 of 2 min". */
export function BufferMeter({ buffered, keep }: { buffered: number; keep: number }) {
  const { t } = useTranslation()
  const shown = Math.min(buffered, keep)
  return (
    <div>
      <Group justify="space-between">
        <Text fw={500}>{t('video.settings.buffer')}</Text>
        <Text size="sm" style={{ fontVariantNumeric: 'tabular-nums' }}>
          {clockWhole(shown)} {t('video.settings.of')} {span(keep)}
        </Text>
      </Group>
      <Progress size={8} value={(shown / keep) * 100} aria-label={t('video.settings.bufferFill')} />
    </div>
  )
}

/**
 * What practice mode lets the user choose, the same in every phase: how
 * far behind live the view is, how much of the past is kept, whether runs
 * are looked for meanwhile, and (on a desktop) the keys. Mirror, crop and full screen are on the picture.
 */
export function VideoPracticeSettings({ practice, phone }: { practice: Practice; phone: boolean }) {
  const { t } = useTranslation()
  const choices = phone ? KEEP_CHOICES.phone : KEEP_CHOICES.desktop
  return (
    <Stack gap="md">
      <div>
        <Group justify="space-between">
          <FieldLabel
            fieldId="practice-delay"
            label={t('video.settings.delay')}
            hintLabel={t('video.settings.aboutThe')}
            hint={t('video.settings.longEnoughWalk')}
          />
          <Text size="sm" style={{ fontVariantNumeric: 'tabular-nums' }}>
            {practice.delay} s
          </Text>
        </Group>
        <Slider
          min={3}
          max={30}
          step={1}
          value={practice.delay}
          onChange={practice.setDelay}
          label={null}
          {...fieldHintProps('practice-delay')}
          aria-label={t('video.settings.delaySeconds')}
        />
      </div>
      <div>
        <FieldLabel
          fieldId="practice-keep"
          label={t('video.settings.keepLast')}
          hintLabel={t('video.settings.aboutTheBuffer')}
          hint={keepHint(practice.keep, phone)}
        />
        <SegmentedControl
          fullWidth
          {...fieldHintProps('practice-keep')}
          value={String(practice.keep)}
          onChange={(value) => practice.setKeep(Number(value))}
          data={choices.map((seconds) => ({ value: String(seconds), label: span(seconds) }))}
        />
      </div>
      <Group justify="space-between" wrap="nowrap">
        <FieldLabel
          fieldId="practice-runs"
          label={t('video.settings.findRuns')}
          hintLabel={t('video.settings.aboutFindingRuns')}
          hint={t('video.settings.findRunsHint')}
        />
        <Switch
          {...fieldHintProps('practice-runs')}
          checked={practice.findingRuns}
          onChange={(event) => practice.setFindingRuns(event.currentTarget.checked)}
        />
      </Group>
      {!phone && (
        <>
          <Divider />
          <Stack gap={6}>
            <Text fw={500}>{t('video.settings.keys')}</Text>
            {shortcutsFor(practice.phase).map(([what, keys]) => (
              <Group key={what} justify="space-between" wrap="nowrap" gap="sm">
                <Text size="xs" c="dimmed">
                  {what}
                </Text>
                <Kbd size="xs">{keys}</Kbd>
              </Group>
            ))}
          </Stack>
        </>
      )}
    </Stack>
  )
}
