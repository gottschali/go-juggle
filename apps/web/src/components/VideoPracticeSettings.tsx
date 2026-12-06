import { Divider, Group, Kbd, Progress, SegmentedControl, Slider, Stack, Text } from '@mantine/core'
import type { Camera, Practice } from '../lib/practice/usePractice'
import { keepHint, shortcutsFor } from '../lib/practice/shortcuts'
import { clockWhole, span } from '../lib/practice/format'
import { fieldHintProps } from '../lib/fieldHint'
import { FieldLabel } from './FieldLabel'

const KEEP_CHOICES = { desktop: [60, 120, 300, 600], phone: [60, 120, 300] }

/** The front or back camera, chosen before the camera starts. */
export function CameraChoice({
  camera,
  onChange,
}: {
  camera: Camera
  onChange: (camera: Camera) => void
}) {
  return (
    <div>
      <FieldLabel
        fieldId="practice-camera"
        label="Camera"
        hintLabel="About the camera"
        hint={
          camera === 'front'
            ? 'You can see the screen while you juggle.'
            : 'Sharper, but you cannot see the screen. Use it with a long delay.'
        }
      />
      <SegmentedControl
        fullWidth
        {...fieldHintProps('practice-camera')}
        value={camera}
        onChange={(value) => onChange(value as Camera)}
        data={[
          { value: 'front', label: 'Front' },
          { value: 'back', label: 'Back' },
        ]}
      />
    </div>
  )
}

/** The buffer's fill while the camera is on: "1:24 of 2 min". */
export function BufferMeter({ buffered, keep }: { buffered: number; keep: number }) {
  const shown = Math.min(buffered, keep)
  return (
    <div>
      <Group justify="space-between">
        <Text fw={500}>Buffer</Text>
        <Text size="sm" style={{ fontVariantNumeric: 'tabular-nums' }}>
          {clockWhole(shown)} of {span(keep)}
        </Text>
      </Group>
      <Progress size={8} value={(shown / keep) * 100} aria-label="Buffer fill" />
    </div>
  )
}

/**
 * What practice mode lets the user choose, the same in every phase: how
 * far behind live the view is, how much of the past is kept, and (on a
 * desktop) the keys. Mirror, crop and full screen are on the picture.
 */
export function VideoPracticeSettings({ practice, phone }: { practice: Practice; phone: boolean }) {
  const choices = phone ? KEEP_CHOICES.phone : KEEP_CHOICES.desktop
  return (
    <Stack gap="md">
      <div>
        <Group justify="space-between">
          <FieldLabel
            fieldId="practice-delay"
            label="Delay"
            hintLabel="About the delay"
            hint="Long enough to walk from where you juggle to the screen."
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
          aria-label="Delay in seconds"
        />
      </div>
      <div>
        <FieldLabel
          fieldId="practice-keep"
          label="Keep the last"
          hintLabel="About the buffer"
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
      {!phone && (
        <>
          <Divider />
          <Stack gap={6}>
            <Text fw={500}>Keys</Text>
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
