import { Alert, Button, Group, Progress, Stack, Text, Tooltip } from '@mantine/core'
import type { JugglingRun, RunFinderState } from '@gojuggle/video-tracker-react'
import { useTranslation } from 'react-i18next'
import { accentColor, dangerColor, neutralColor } from '../colors'
import { SplitMoveIcon, WarningIcon } from '../icons'
import { clock, span } from '../lib/practice/format'

/** The whole seconds a run covers, as the stage's range takes them. */
const secondsOf = (run: JugglingRun, duration: number): [number, number] => {
  const start = Math.max(0, Math.floor(run.start))
  return [start, Math.min(Math.ceil(duration), Math.max(start + 1, Math.ceil(run.end)))]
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
  onSelectRange,
}: {
  finder: RunFinderState
  duration: number
  range: readonly [number, number]
  disabled?: boolean
  onScan: () => void
  onSelectRange: (start: number, end: number) => void
}) {
  const { t } = useTranslation()
  const runs = finder.result?.runs ?? []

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
      {finder.status === 'scanning' && (
        <Progress value={finder.progress * 100} aria-label={t('video.runs.scanProgress')} />
      )}
      {finder.status === 'error' && (
        <Alert color={dangerColor} icon={<WarningIcon />} title={t('video.runs.scanFailed')}>
          {finder.error}
        </Alert>
      )}
      {finder.status === 'done' &&
        (runs.length === 0 ? (
          <Text size="xs" c="dimmed">
            {t('video.runs.noneFound')}
          </Text>
        ) : (
          <Group gap={6}>
            {runs.map((run, i) => {
              const [start, end] = secondsOf(run, duration)
              const picked = range[0] === start && range[1] === end
              return (
                <Button
                  key={run.start}
                  size="compact-xs"
                  variant={picked ? 'filled' : 'light'}
                  color={picked ? accentColor : neutralColor}
                  aria-pressed={picked}
                  onClick={() => onSelectRange(start, end)}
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
        ))}
    </Stack>
  )
}
