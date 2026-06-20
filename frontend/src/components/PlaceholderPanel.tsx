import { Badge, Stack, Text } from '@mantine/core'

interface PlaceholderPanelProps {
  status: string
  details?: string
}

export function PlaceholderPanel({ status, details }: PlaceholderPanelProps) {
  return (
    <Stack gap="xs">
      <Text size="sm">{status}</Text>
      {details ? (
        <Text size="sm" c="dimmed">
          {details}
        </Text>
      ) : null}
    </Stack>
  )
}
