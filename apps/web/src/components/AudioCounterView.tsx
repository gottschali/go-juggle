import { capitalizeFirst } from '../lib/translationText'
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

/** What the counter is doing right now, in a sentence. */
function statusText(counter: AudioCounterState): string {
  if (!counter.isRecording)
    return i18next.t(
      'audio.startRecordingThenJuggleEachRunIsTimedOn',
      'Start recording, then juggle: each run is timed on its own.',
    )
  if (!counter.isJuggling)
    return i18next.t('audio.listeningForJuggling', 'Listening for juggling...')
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
          label={capitalizeFirst(t('shared.pattern', 'Pattern'))}
          placeholder={t('audio.eg5BallCascade', 'e.g. 5 ball cascade')}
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
          {isRecording
            ? t('shared.stopRecording', 'Stop recording')
            : t('audio.startRecording', 'Start recording')}
        </Button>

        <FileButton onChange={(f) => f && void counter.analyzeFile(f)} accept="audio/*,video/*">
          {(props) => (
            <Button
              {...props}
              variant="default"
              disabled={isRecording || isAnalyzing}
              leftSection={isAnalyzing ? <Loader size={16} /> : <UploadIcon size={18} />}
            >
              {isAnalyzing
                ? t('audio.analyzing', 'Analyzing...')
                : t('audio.uploadARecording', 'Upload a recording')}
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
              {t('audio.aboutCatchesSoFarCatches', 'about {{catchesSoFar}} catches', {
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
        <Alert
          color={warningColor}
          icon={<WarningIcon size={18} />}
          title={t('audio.itIsLoudHere', 'It is loud here')}
        >
          {t(
            'audio.overMusicAFanOrACrowdTheCatchesDoNot',
            'Over music, a fan or a crowd the catches do not stand out, so runs can be missed or cut short. Bring the device closer or find a quieter spot. Otherwise time this practice by hand: logging a trick has a stopwatch.',
          )}
        </Alert>
      ) : null}
      {counter.micError ? (
        <Alert
          color={dangerColor}
          icon={<WarningIcon size={18} />}
          title={t('audio.microphoneUnavailable', 'Microphone unavailable')}
        >
          {t(
            'audio.micErrorCheckThatAMicrophoneIsConnected',
            '{{micError}}. Check that a microphone is connected and that this site is allowed to use it, then try again.',
            { micError: counter.micError },
          )}
        </Alert>
      ) : null}
      {counter.fileError ? (
        <Alert
          color={dangerColor}
          icon={<WarningIcon size={18} />}
          title={t('audio.thatRecordingCouldNotBeAnalyzed', 'That recording could not be analyzed')}
        >
          {counter.fileError}.
        </Alert>
      ) : null}

      {runs.length > 0 ? (
        <Stack gap={6}>
          <Group gap="xs">
            <TableViewIcon size={18} />
            <Text fw={600} size="sm">
              {t('audio.completedRuns', 'Completed runs')}
            </Text>
          </Group>
          <Table.ScrollContainer minWidth={520}>
            <Table withTableBorder withColumnBorders striped highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('shared.run', 'Run')}</Table.Th>
                  <Table.Th>{capitalizeFirst(t('shared.pattern', 'Pattern'))}</Table.Th>
                  <Table.Th>{t('shared.time', 'Time')}</Table.Th>
                  <Table.Th>{t('shared.catchesLabel', 'Catches')}</Table.Th>
                  <Table.Th>{t('audio.finished', 'Finished')}</Table.Th>
                  {loggedIn ? <Table.Th>{t('audio.practiceLog', 'Practice Log')}</Table.Th> : null}
                  <Table.Th>
                    <VisuallyHidden>{t('common:actions', 'Actions')}</VisuallyHidden>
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
                      <Table.Td>
                        {count == null ? '-' : t('shared.aboutCount', 'about {{count}}', { count })}
                      </Table.Td>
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
                              <Tooltip
                                label={t(
                                  'audio.mergeWithTheRunAboveOneRunCutInTwo',
                                  'Merge with the run above: one run, cut in two',
                                )}
                              >
                                <ActionIcon
                                  color={neutralColor}
                                  aria-label={t(
                                    'audio.mergeWithTheRunAbove',
                                    'Merge with the run above',
                                  )}
                                  onClick={() => merge(runs[i - 1], run)}
                                >
                                  <MergeIcon size={16} />
                                </ActionIcon>
                              </Tooltip>
                            ) : null
                          }
                          <ActionIcon
                            color={dangerColor}
                            aria-label={t('audio.removeRun', 'Remove run')}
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
                {t(
                  'audio.theseRunsAreGoneWhenYouLeaveThisPage',
                  'These runs are gone when you leave this page.',
                )}
              </Text>
              <LoginButton label={t('audio.logInToKeepThem', 'Log in to keep them')} />
              <Button
                size="xs"
                variant="subtle"
                onClick={() => guest.mutate()}
                loading={guest.isPending}
              >
                {t('audio.startWithoutAnAccount', 'Start without an account')}
              </Button>
            </Group>
          )}
        </Stack>
      ) : null}

      <Alert color={neutralColor} icon={<PrivacyIcon size={18} />}>
        <Text size="sm">
          {t(
            'audio.audioIsProcessedEntirelyOnYourDeviceAnd',
            'Audio is processed entirely on your device and never leaves it.',
          )}
        </Text>
        <Text size="sm" c="dimmed" mt={4}>
          {t(
            'audio.theCounterListensForTheRhythmOfCatches',
            "The counter listens for the rhythm of catches and times each run from start to stop. The catch count is an estimate from the run's length and tempo, not a tally of every catch. It works best with the device within a few metres; loud music or a second juggler nearby can throw it off.",
          )}
        </Text>
      </Alert>
    </Stack>
  )
}
