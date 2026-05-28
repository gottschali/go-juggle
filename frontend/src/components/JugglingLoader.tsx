import { Stack, Text } from '@mantine/core'

interface JugglingLoaderProps {
  message: string
}

export function JugglingLoader({ message }: JugglingLoaderProps) {
  return (
    <Stack gap={6} align="center">
      <div className="juggling-loader" aria-hidden="true">
        <span className="juggling-ball juggling-ball-one" />
        <span className="juggling-ball juggling-ball-two" />
        <span className="juggling-ball juggling-ball-three" />
      </div>
      <Text size="sm">{message}</Text>
    </Stack>
  )
}
