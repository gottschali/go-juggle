import { Group, Paper, Stack, Text } from '@mantine/core'

/**
 * A transformation's answer on the Siteswap Transformations page, framed the
 * same for every tool (each has its own path, /apps/transform/<tool>): a card
 * of TransformResultRows, or of whatever the tool draws. A new tool puts its
 * answer in one, so the page reads alike whichever tool is open.
 */
export function TransformResultCard({ children }: { children: React.ReactNode }) {
  return (
    <Paper p="sm">
      <Stack gap="xs">{children}</Stack>
    </Paper>
  )
}

/** One line of a TransformResultCard: what it is on the left, the pattern or value on the right. */
export function TransformResultRow({
  label,
  children,
}: {
  label: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <Group justify="space-between" wrap="wrap" gap="xs">
      {typeof label === 'string' ? <Text size="sm">{label}</Text> : label}
      {children}
    </Group>
  )
}
