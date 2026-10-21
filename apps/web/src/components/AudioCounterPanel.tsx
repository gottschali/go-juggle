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
} from '@mantine/core'
import {
  DeleteIcon,
  PrivacyIcon,
  RecordIcon,
  StopIcon,
  TableViewIcon,
  UploadIcon,
  WarningIcon,
} from '../icons'
import { useAudioCounter } from '@gojuggle/audio-tracker-react'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { useAudioPracticeLog } from '../hooks/useAudioPracticeLog'
import { AudioPracticeMode, RunLogCell } from './AudioPracticeMode'
import classes from './AudioCounterPanel.module.css'
import { PlaceholderPanel } from './PlaceholderPanel'
import { dangerColor, neutralColor } from '../colors'

/**
 * Real-time juggling catch counter, driven from the microphone. Grant mic
 * access and start juggling; the tracker locks onto the rhythm and keeps
 * counting through quiet catches. A recording can also be uploaded for the
 * same offline analysis. Logged in, completed runs can be logged to the
 * user's practice as they finish (see AudioPracticeMode).
 */
export default function AudioCounterPanel() {
  const loggedIn = Boolean(useCurrentUser().data)
  const practice = useAudioPracticeLog(loggedIn)
  const {
    count,
    isRecording,
    isAnalyzing,
    isDetecting,
    sequences,
    error,
    pattern,
    setPattern,
    toggle,
    analyzeFile,
    removeSequence,
  } = useAudioCounter({ onSequence: practice.onRun })

  return (
    <Stack gap="md">
      {loggedIn ? (
        <AudioPracticeMode practice={practice} onTrick={(label) => setPattern(label)} />
      ) : (
        <TextInput
          label="Pattern"
          placeholder="e.g. 5 ball cascade"
          value={pattern}
          onChange={(e) => setPattern(e.currentTarget.value)}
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
          onClick={toggle}
        >
          {isRecording ? 'Stop recording' : 'Start recording'}
        </Button>

        <FileButton onChange={(f) => f && void analyzeFile(f)} accept="audio/*">
          {(props) => (
            <Button
              {...props}
              variant="default"
              disabled={isRecording || isAnalyzing}
              leftSection={isAnalyzing ? <Loader size={16} /> : <UploadIcon size={18} />}
            >
              {isAnalyzing ? 'Analyzing…' : 'Upload a recording'}
            </Button>
          )}
        </FileButton>
      </Group>

      <Group align="baseline" gap="xs">
        <Text fw={700} fz={48} lh={1}>
          {count}
        </Text>
        <Text c="dimmed">catches{isRecording ? ' (live run)' : ''}</Text>
      </Group>
      {isRecording && isDetecting && count === 0 ? (
        <Text size="sm" c="dimmed">
          Hearing something, listening for a steady rhythm to lock onto…
        </Text>
      ) : null}

      {error ? (
        <Alert color={dangerColor} icon={<WarningIcon size={18} />} title="Microphone unavailable">
          {error}. Check that a microphone is connected and that this site is allowed to use it,
          then try again.
        </Alert>
      ) : null}

      <Alert color={neutralColor} icon={<PrivacyIcon size={18} />}>
        <Text size="sm">
          This is an early experiment with a very naive tracker: counts can be inaccurate. We're
          working on making it more robust.
        </Text>
        <Text size="sm" mt={4}>
          Audio is processed entirely on your device and never leaves it.
        </Text>
        <Text size="sm" c="dimmed" mt={4}>
          Counting works best in a quiet room. Background noise, music, or conversation nearby can
          throw off the count.
        </Text>
      </Alert>

      {sequences.length > 0 ? (
        <Stack gap={6}>
          <Group gap="xs">
            <TableViewIcon size={18} />
            <Text fw={600} size="sm">
              Completed runs
            </Text>
          </Group>
          <Table.ScrollContainer minWidth={520}>
            <Table withTableBorder withColumnBorders striped highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Run</Table.Th>
                  <Table.Th>Pattern</Table.Th>
                  <Table.Th>Catches</Table.Th>
                  <Table.Th>Logged at</Table.Th>
                  {loggedIn ? <Table.Th>Practice log</Table.Th> : null}
                  <Table.Th />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {sequences.map((s, i) => (
                  <Table.Tr key={i}>
                    <Table.Td>{i + 1}</Table.Td>
                    <Table.Td>{s.pattern || '-'}</Table.Td>
                    <Table.Td>{s.length}</Table.Td>
                    <Table.Td>{s.endTime.toLocaleTimeString()}</Table.Td>
                    {loggedIn ? (
                      <Table.Td>
                        <RunLogCell seq={s} practice={practice} />
                      </Table.Td>
                    ) : null}
                    <Table.Td>
                      <ActionIcon
                        color={dangerColor}
                        aria-label="Remove run"
                        onClick={() => {
                          // A logged run goes from the practice log too.
                          void practice.unlog(s)
                          removeSequence(i)
                        }}
                      >
                        <DeleteIcon size={16} />
                      </ActionIcon>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Stack>
      ) : null}
    </Stack>
  )
}

/** The dashboard card's view: counting needs the microphone, so it only invites. */
export function AudioCounterCard() {
  return <PlaceholderPanel status="Open the Audio Counter to count catches live from the mic." />
}
