import { Badge, Button, Card, Group, Stack, Text, Title } from '@mantine/core'
import { Link } from 'react-router-dom'

interface MiniAppCardProps {
  title: string
  description: string
  children: React.ReactNode
  actionLabel?: string
  actionTo?: string
  status?: string
}

export function MiniAppCard({
  title,
  description,
  children,
  actionLabel,
  actionTo,
  status,
}: MiniAppCardProps) {
  return (
    <Card withBorder radius="md" padding="lg">
      <Stack gap="sm">
        <Group justify="space-between" align="flex-start">
          <div>
            <Title order={3}>{title}</Title>
            <Text c="dimmed" size="sm">
              {description}
            </Text>
          </div>
          {status ? <Badge variant="light">{status}</Badge> : null}
        </Group>
        {children}
        {actionTo ? (
          <Group justify="flex-end">
            <Button component={Link} to={actionTo} variant="light" size="sm">
              {actionLabel ?? 'Open'}
            </Button>
          </Group>
        ) : null}
      </Stack>
    </Card>
  )
}
