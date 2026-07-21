import { Alert, Badge, Button, FileButton, Group, Loader, Stack, Table, Text } from '@mantine/core'
import { RecordIcon } from '@phosphor-icons/react/dist/icons/Record'
import { StopIcon } from '@phosphor-icons/react/dist/icons/Stop'
import { UploadSimpleIcon } from '@phosphor-icons/react/dist/icons/UploadSimple'
import { ShieldCheckIcon } from '@phosphor-icons/react/dist/icons/ShieldCheck'
import { WarningIcon } from '@phosphor-icons/react/dist/icons/Warning'
import { TableIcon } from '@phosphor-icons/react/dist/icons/Table'
import { useAudioCounter } from '@gojuggle/audio-tracker-react'
import classes from './AudioCounterPanel.module.css'

/**
 * Real-time juggling catch counter, driven from the microphone. Grant mic
 * access and start juggling; the tracker locks onto the rhythm and keeps
 * counting through quiet catches. A recording can also be uploaded for the
 * same offline analysis.
 */
export function AudioCounterPanel() {
  const { count, isRecording, isAnalyzing, sequences, error, toggle, analyzeFile, reset } =
    useAudioCounter()

  return (
    <Stack gap="md">
      <Text size="sm" c="dimmed">
        Counts juggling catches in real time from the microphone. Grant mic
        access and start juggling; the tracker locks onto the rhythm and keeps
        counting through quiet catches.
      </Text>

      <Group>
        <Button
          color="red"
          variant={isRecording ? 'filled' : 'light'}
          className={isRecording ? classes.pulsing : undefined}
          leftSection={isRecording ? <StopIcon size={18} weight="fill" /> : <RecordIcon size={18} weight="fill" />}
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
              leftSection={
                isAnalyzing ? <Loader size={16} /> : <UploadSimpleIcon size={18} />
              }
            >
              {isAnalyzing ? 'Analyzing…' : 'Upload a recording'}
            </Button>
          )}
        </FileButton>

        {sequences.length > 0 ? (
          <Button variant="subtle" onClick={reset}>
            Clear runs
          </Button>
        ) : null}
      </Group>

      <Group align="baseline" gap="xs">
        <Text fw={700} fz={48} lh={1}>
          {count}
        </Text>
        <Text c="dimmed">catches{isRecording ? ' (live run)' : ''}</Text>
      </Group>

      {error ? (
        <Alert color="red" variant="light" icon={<WarningIcon size={18} />} title="Microphone unavailable">
          {error}. Check that a microphone is connected and that this site is
          allowed to use it, then try again.
        </Alert>
      ) : null}

      <Alert color="gray" variant="light" icon={<ShieldCheckIcon size={18} />}>
        <Text size="sm">
          Audio is processed entirely on your device and never leaves it.
        </Text>
        <Text size="sm" c="dimmed" mt={4}>
          Counting works best in a quiet room. Background noise, music, or
          conversation nearby can throw off the count.
        </Text>
      </Alert>

      {sequences.length > 0 ? (
        <Stack gap={6}>
          <Group gap="xs">
            <TableIcon size={18} />
            <Text fw={600} size="sm">
              Completed runs
            </Text>
          </Group>
          <Table withTableBorder withColumnBorders striped highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Run</Table.Th>
                <Table.Th>Catches</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {sequences.map((s, i) => (
                <Table.Tr key={i}>
                  <Table.Td>
                    <Badge variant="light">{i + 1}</Badge>
                  </Table.Td>
                  <Table.Td>{s.length}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Stack>
      ) : null}
    </Stack>
  )
}
