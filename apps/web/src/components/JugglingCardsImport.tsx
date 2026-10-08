import { Alert, Button, Group, Stack, Text, TextInput } from '@mantine/core'
import { useState } from 'react'
import type { JugglingCard } from '../lib/jugglingCards'
import { cardsFromSiteswap } from '../lib/jugglingCardsSiteswap'
import { dangerColor } from '../colors'

interface JugglingCardsImportProps {
  onImport: (result: { balls: number; multiplex: number; cards: JugglingCard[] }) => void
}

const EXAMPLES = ['522', '441', '[43]23']

export function JugglingCardsImport({ onImport }: JugglingCardsImportProps) {
  const [text, setText] = useState('')
  const [error, setError] = useState('')

  const handleVisualize = async () => {
    const result = await cardsFromSiteswap(text)
    if ('error' in result) {
      setError(result.error)
      return
    }
    setError('')
    onImport(result)
  }

  return (
    <Stack gap="xs">
      <Text fw={600}>Import a siteswap</Text>
      <Group gap="xs">
        <Text size="sm" c="dimmed">
          Type a siteswap to see it as a card sequence, e.g.
        </Text>
        {EXAMPLES.map((example) => (
          <Button key={example} variant="subtle" size="compact-xs" onClick={() => setText(example)}>
            {example}
          </Button>
        ))}
      </Group>
      <Group>
        <TextInput
          aria-label="Siteswap pattern to import"
          placeholder="e.g. 522"
          value={text}
          onChange={(event) => {
            setText(event.currentTarget.value)
            setError('')
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') handleVisualize()
          }}
          style={{ flex: 1 }}
        />
        <Button onClick={handleVisualize}>Visualize</Button>
      </Group>
      {error && (
        <Alert color={dangerColor} variant="light">
          {error}
        </Alert>
      )}
    </Stack>
  )
}
