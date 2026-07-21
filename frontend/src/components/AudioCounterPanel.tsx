import { Badge, Button, Group, Stack, Text } from '@mantine/core'
import { useAudioCounter } from '@gojuggle/audio-tracker-react'

/**
 * Real-time juggling catch counter, driven from the microphone by the rhythm
 * tracker in @gojuggle/audio-tracker-core. All logic lives in the packages;
 * this panel is just the UI.
 */
export function AudioCounterPanel() {
  const { count, isRecording, sequences, error, toggle, reset } = useAudioCounter()

  return (
    <Stack gap="md">
      <Text size="sm" c="dimmed">
        Counts juggling catches in real time from the microphone. Grant mic
        access and start juggling — the tracker locks onto the rhythm and keeps
        counting through quiet catches.
      </Text>

      <Group>
        <Button color={isRecording ? 'red' : undefined} onClick={toggle}>
          {isRecording ? 'Stop recording' : 'Start recording'}
        </Button>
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
        <Text c="red" size="sm">
          Microphone error: {error}
        </Text>
      ) : null}

      {sequences.length > 0 ? (
        <Stack gap={4}>
          <Text fw={600} size="sm">
            Completed runs
          </Text>
          {sequences.map((s, i) => (
            <Group key={i} gap="xs">
              <Badge variant="light">Run {i + 1}</Badge>
              <Text size="sm">{s.length} catches</Text>
            </Group>
          ))}
        </Stack>
      ) : null}
    </Stack>
  )
}
