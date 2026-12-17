import { capitalizeFirst, withExample } from '../lib/translationText'
import {
  Alert,
  ActionIcon,
  Button,
  FileButton,
  Group,
  Loader,
  Stack,
  Table,
  Text,
  TextInput,
  Tooltip,
  VisuallyHidden,
} from '@mantine/core'
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  DeleteIcon,
  MergeIcon,
  PrivacyIcon,
  RecordIcon,
  StopIcon,
  TableViewIcon,
  UploadIcon,
  WarningIcon,
} from '../icons'
import {
  estimatedCatches as heardCatches,
  type AudioCounterState,
  type AudioRun,
} from '@gojuggle/audio-tracker-react'
import { startGuest } from '../api/auth'
import { siteswapQueries } from '../api/siteswap'
import { trickQueries } from '../api/tricks'
import { formatClock, formatDuration } from '../lib/duration'
import { invalidateSession } from '../lib/invalidate'
import { estimatedCatches as catchesAtRate } from '../lib/rate'
import { AudioPracticeMode, RunLogCell, type PracticeLog } from './AudioPracticeMode'
import classes from './AudioCounterPanel.module.css'
import { dangerColor, neutralColor, warningColor } from '../colors'
import { LoginButton } from './LoginButton'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'
import { noun } from '../lib/noun'

/** What the counter is doing right now, in a sentence. */
function statusText(counter: AudioCounterState): string {
  if (!counter.isRecording) return i18next.t('audio.startRecordingJuggle')
  if (!counter.isJuggling) return i18next.t('audio.listeningJuggling')
  return 'Juggling'
}

/**
 * The Audio Counter's screen: the record and upload buttons, the timer of the
 * run in progress, and the table of completed runs. It only draws the state
 * it is handed; AudioCounterPanel is what owns the microphone.
 */
export function AudioCounterView({
  counter,
  loggedIn,
  practice,
}: {
  counter: AudioCounterState
  /** Signed in, the practice mode replaces the free-text pattern field. */
  loggedIn: boolean
  practice: PracticeLog
}) {
  const { t } = useTranslation()
  const { isRecording, isAnalyzing, isJuggling, elapsedSec, runs } = counter
  // A run's catches come from its own tempo. When no rhythm could be heard,
  // the picked trick's rate stands in, and failing that (signed out, or
  // offline) the rate of the pattern itself when it is a siteswap, which the
  // local siteswap engine computes without the server.
  const trickRate = useQuery({
    ...trickQueries.rate(practice.trick?.id ?? ''),
    enabled: loggedIn && practice.trick != null,
  }).data
  const patterns = [...new Set(runs.map((run) => run.pattern).filter(Boolean))]
  const patternRates = useQueries({
    // Most pattern names are not siteswaps: that is an answer, not a failure to retry.
    queries: patterns.map((pattern) => ({ ...siteswapQueries.info(pattern), retry: false })),
  })
  const catches = (run: AudioRun): number | null => {
    const heard = heardCatches(run)
    if (heard != null) return heard
    const atTrickRate = catchesAtRate(run.durationSec, trickRate)
    if (atTrickRate != null) return atTrickRate
    const perMinute = patternRates[patterns.indexOf(run.pattern)]?.data?.catches_per_minute
    return perMinute ? Math.round((run.durationSec * perMinute) / 60) : null
  }
  // Signed out, the runs on screen can still be kept: a guest account starts
  // without leaving the page, and they are logged from the table after.
  const queryClient = useQueryClient()
  const guest = useMutation({
    mutationFn: startGuest,
    onSuccess: () => invalidateSession(queryClient),
    meta: { showsError: true },
  })
  // A run the detector cut in two at a quiet stretch is put back together,
  // and what was logged of its parts with it.
  const merge = (first: AudioRun, second: AudioRun) => {
    const merged = counter.mergeRuns(first, second)
    if (merged) void practice.replace([first, second], merged)
  }
  const catchesSoFar =
    isJuggling && counter.catchesPerSecond != null
      ? Math.round(elapsedSec * counter.catchesPerSecond)
      : null

  return (
    <Stack gap="md">
      {loggedIn ? (
        <AudioPracticeMode practice={practice} onTrick={(label) => counter.setPattern(label)} />
      ) : (
        <TextInput
          label={capitalizeFirst(noun('pattern', 1, 'title'))}
          placeholder={withExample(t('audio.fiveBallCascade'))}
          value={counter.pattern}
          onChange={(e) => counter.setPattern(e.currentTarget.value)}
          maw={320}
        />
      )}

      <Group>
        <Button
          color={dangerColor}
          variant={isRecording ? 'filled' : 'light'}
          className={isRecording ? classes.pulsing : undefined}
          leftSection={
            isRecording ? (
              <StopIcon size={18} weight="fill" />
            ) : (
              <RecordIcon size={18} weight="fill" />
            )
          }
          onClick={counter.toggle}
        >
          {isRecording ? t('common.stopRecording') : t('audio.startRecording')}
        </Button>

        <FileButton onChange={(f) => f && void counter.analyzeFile(f)} accept="audio/*,video/*">
          {(props) => (
            <Button
              {...props}
              variant="default"
              disabled={isRecording || isAnalyzing}
              leftSection={isAnalyzing ? <Loader size={16} /> : <UploadIcon size={18} />}
            >
              {isAnalyzing ? t('audio.analyzing') : t('audio.uploadRecording')}
            </Button>
          )}
        </FileButton>
      </Group>

      <Stack gap={4}>
        <Group align="baseline" gap="xs">
          <Text
            fw={700}
            fz={48}
            lh={1}
            c={isJuggling ? undefined : 'dimmed'}
            className={classes.clock}
          >
            {formatClock(elapsedSec)}
          </Text>
          {catchesSoFar != null ? (
            <Text c="dimmed">
              {t('audio.catchesSoFarCatches', {
                catchesSoFar,
              })}
            </Text>
          ) : null}
        </Group>
        <Text size="sm" c="dimmed" role="status">
          {statusText(counter)}
        </Text>
      </Stack>

      {counter.isNoisy ? (
        <Alert color={warningColor} icon={<WarningIcon size={18} />} title={t('audio.loud')}>
          {t('audio.musicFanCrowd')}
        </Alert>
      ) : null}
      {counter.micError ? (
        <Alert
          color={dangerColor}
          icon={<WarningIcon size={18} />}
          title={t('audio.microphoneUnavailable')}
        >
          {t('audio.micErrorCheckMicrophone', { micError: counter.micError })}
        </Alert>
      ) : null}
      {counter.fileError ? (
        <Alert
          color={dangerColor}
          icon={<WarningIcon size={18} />}
          title={t('audio.recordingNotAnalyzed')}
        >
          {counter.fileError}.
        </Alert>
      ) : null}

      {runs.length > 0 ? (
        <Stack gap={6}>
          <Group gap="xs">
            <TableViewIcon size={18} />
            <Text fw={600} size="sm">
              {t('audio.completedRuns')}
            </Text>
          </Group>
          <Table.ScrollContainer minWidth={520}>
            <Table withTableBorder withColumnBorders striped highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{noun('run', 1, 'title')}</Table.Th>
                  <Table.Th>{capitalizeFirst(noun('pattern', 1, 'title'))}</Table.Th>
                  <Table.Th>{t('common.time')}</Table.Th>
                  <Table.Th>{t('common.catches')}</Table.Th>
                  <Table.Th>{t('audio.finished')}</Table.Th>
                  {loggedIn ? <Table.Th>{t('audio.practiceLog')}</Table.Th> : null}
                  <Table.Th>
                    <VisuallyHidden>{t('common.actions')}</VisuallyHidden>
                  </Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {runs.map((run, i) => {
                  const count = catches(run)
                  return (
                    // Runs of one recording never overlap, so where one starts names it.
                    <Table.Tr key={`${run.source}:${run.start}`}>
                      <Table.Td>{i + 1}</Table.Td>
                      <Table.Td>{run.pattern || '-'}</Table.Td>
                      <Table.Td>{formatDuration(run.durationSec)}</Table.Td>
                      <Table.Td>{count == null ? '-' : t('audio.count', { count })}</Table.Td>
                      <Table.Td>{run.endedAt.toLocaleTimeString()}</Table.Td>
                      {loggedIn ? (
                        <Table.Td>
                          <RunLogCell run={run} practice={practice} />
                        </Table.Td>
                      ) : null}
                      <Table.Td>
                        <Group gap={4} wrap="nowrap" justify="flex-end">
                          {
                            // Only runs of one recording: their times compare.
                            // Not while either is still being logged: its log would
                            // land beside the merged run's and count twice.
                            i > 0 &&
                            runs[i - 1].source === run.source &&
                            practice.runs.get(runs[i - 1])?.status !== 'logging' &&
                            practice.runs.get(run)?.status !== 'logging' ? (
                              <Tooltip label={t('audio.mergeRunAboveCut')}>
                                <ActionIcon
                                  color={neutralColor}
                                  aria-label={t('audio.mergeRunAbove')}
                                  onClick={() => merge(runs[i - 1], run)}
                                >
                                  <MergeIcon size={16} />
                                </ActionIcon>
                              </Tooltip>
                            ) : null
                          }
                          <ActionIcon
                            color={dangerColor}
                            aria-label={t('audio.removeRun')}
                            onClick={() => {
                              // A logged run goes from the practice log too.
                              void practice.unlog(run)
                              counter.removeRun(run)
                            }}
                          >
                            <DeleteIcon size={16} />
                          </ActionIcon>
                        </Group>
                      </Table.Td>
                    </Table.Tr>
                  )
                })}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          {loggedIn ? null : (
            <Group gap="xs">
              <Text size="sm" c="dimmed">
                {t('audio.runsGoneWhen')}
              </Text>
              <LoginButton label={t('audio.logKeepThem')} />
              <Button
                size="xs"
                variant="subtle"
                onClick={() => guest.mutate()}
                loading={guest.isPending}
              >
                {t('audio.startWithoutAccount')}
              </Button>
            </Group>
          )}
        </Stack>
      ) : null}

      <Alert color={neutralColor} icon={<PrivacyIcon size={18} />}>
        <Text size="sm">{t('audio.processedEntirely')}</Text>
        <Text size="sm" c="dimmed" mt={4}>
          {t('audio.counterListensRhythm')}
        </Text>
      </Alert>
    </Stack>
  )
}
