import { Alert, Button, Group, Progress, Stack, Text, Tooltip } from '@mantine/core'
import type { JugglingRun, RunFinderState } from '@gojuggle/video-tracker-react'
import { useTranslation } from 'react-i18next'
import { accentColor, dangerColor, neutralColor } from '../colors'
import { SplitMoveIcon, WarningIcon } from '../icons'
import { clock, span } from '../lib/practice/format'
import { isRunRange } from '../lib/practice/runs'
import type { Range } from '../lib/practice/useReplay'

/**
 * The runs found in a video, one button each: picking one makes it the
 * clip's range. The range's handles still move its start and end after.
 * What the finder can miss is said under them.
 */
export function RunChips({
  runs,
  duration,
  range,
  onSelect,
}: {
  runs: JugglingRun[]
  duration: number
  range: Range
  onSelect: (run: JugglingRun) => void
}) {
  const { t } = useTranslation()
  if (runs.length === 0) {
    return (
      <Text size="xs" c="dimmed">
        {t('video.runs.noneFound')}
      </Text>
    )
  }
  return (
    <Stack gap={6}>
      <Group gap={6}>
        {runs.map((run, i) => {
          const picked = isRunRange(run, duration, range)
          return (
            <Button
              key={run.start}
              size="compact-xs"
              variant={picked ? 'filled' : 'light'}
              color={picked ? accentColor : neutralColor}
              aria-pressed={picked}
              onClick={() => onSelect(run)}
            >
              {t('video.runs.run', {
                index: i + 1,
                start: clock(run.start),
                length: span(run.end - run.start),
              })}
            </Button>
          )
        })}
      </Group>
      <Text size="xs" c="dimmed">
        {t('video.runs.canBeMissing')}
      </Text>
    </Stack>
  )
}

/** While runs are looked for, how far along; when it failed, why. */
export function RunScanStatus({ finder }: { finder: RunFinderState }) {
  const { t } = useTranslation()
  if (finder.status === 'scanning') {
    return <Progress value={finder.progress * 100} aria-label={t('video.runs.scanProgress')} />
  }
  if (finder.status === 'error') {
    return (
      <Alert color={dangerColor} icon={<WarningIcon />} title={t('video.runs.scanFailed')}>
        {finder.error}
      </Alert>
    )
  }
  return null
}

/**
 * Finds the runs of juggling in the loaded video, roughly, and lists them:
 * picking one sets the stage's range to it, to watch or analyse just that run.
 */
export function VideoRunSegments({
  finder,
  duration,
  range,
  disabled,
  onScan,
  onSelect,
}: {
  finder: RunFinderState
  duration: number
  range: Range
  disabled?: boolean
  onScan: () => void
  onSelect: (run: JugglingRun) => void
}) {
  const { t } = useTranslation()
  return (
    <Stack gap="xs" mt="xs">
      <Group gap="xs">
        {finder.status === 'scanning' ? (
          <Button variant="default" size="compact-md" onClick={finder.cancel}>
            {t('video.runs.cancelScan')}
          </Button>
        ) : (
          <Tooltip label={t('video.runs.findRunsHint')}>
            <Button
              variant="default"
              size="compact-md"
              leftSection={<SplitMoveIcon size={16} />}
              disabled={disabled || duration <= 0}
              onClick={onScan}
            >
              {t('video.runs.findRuns')}
            </Button>
          </Tooltip>
        )}
      </Group>
      <RunScanStatus finder={finder} />
      {finder.status === 'done' && (
        <RunChips
          runs={finder.result?.runs ?? []}
          duration={duration}
          range={range}
          onSelect={onSelect}
        />
      )}
    </Stack>
  )
}
