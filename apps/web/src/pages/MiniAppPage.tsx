import { Container, Stack, Text, Title } from '@mantine/core'

interface MiniAppPageProps {
  title: string
  description: string
  children: React.ReactNode
}

export function MiniAppPage({ title, description, children }: MiniAppPageProps) {
  return (
    <Container size="lg">
      <Stack gap="md">
        <div>
          <Title order={2}>{title}</Title>
          {description && (
            <Text c="dimmed" size="sm">
              {description}
            </Text>
          )}
        </div>
        {children}
      </Stack>
    </Container>
  )
}
