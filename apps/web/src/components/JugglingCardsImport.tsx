import { Alert, Button, Group, Stack, Text, TextInput } from '@mantine/core'
import { useState } from 'react'
import type { JugglingCard } from '../lib/jugglingCards'
import { cardsFromSiteswap } from '../lib/jugglingCardsSiteswap'
import { dangerColor } from '../colors'
import { useTranslation } from 'react-i18next'

interface JugglingCardsImportProps {
  onImport: (result: { balls: number; multiplex: number; cards: JugglingCard[] }) => void
}

const EXAMPLES = ['522', '441', '[43]23']

export function JugglingCardsImport({ onImport }: JugglingCardsImportProps) {
  const { t } = useTranslation()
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
      <Text fw={600}>{t('jugglingCards.importASiteswap', 'Import a siteswap')}</Text>
      <Group gap="xs">
        <Text size="sm" c="dimmed">
          {t(
            'jugglingCards.typeASiteswapToSeeItAsACardSequenceEg',
            'Type a siteswap to see it as a card sequence, e.g.',
          )}
        </Text>
        {EXAMPLES.map((example) => (
          <Button key={example} variant="subtle" size="compact-xs" onClick={() => setText(example)}>
            {example}
          </Button>
        ))}
      </Group>
      <Group>
        <TextInput
          aria-label={t('jugglingCards.siteswapPatternToImport', 'Siteswap pattern to import')}
          placeholder={t('jugglingCards.eg522', 'e.g. 522')}
          value={text}
          onChange={(event) => {
            setText(event.currentTarget.value)
            setError('')
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') handleVisualize()
          }}
          flex={1}
        />
        <Button onClick={handleVisualize}>{t('jugglingCards.visualize', 'Visualize')}</Button>
      </Group>
      {error && <Alert color={dangerColor}>{error}</Alert>}
    </Stack>
  )
}
