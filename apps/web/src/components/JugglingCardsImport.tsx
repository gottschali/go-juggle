import { Alert, Button, Group, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import type { JugglingCard } from '../lib/jugglingCards'
import { cardsFromSiteswap } from '../lib/jugglingCardsSiteswap'
import { dangerColor } from '../colors'
import { useTranslation } from 'react-i18next'
import { withExample } from '../lib/translationText'
import { SiteswapPatternInput } from './SiteswapPatternInput'

interface JugglingCardsImportProps {
  /** The balls and the most a hand catches at once, as picked: what the field suggests keeps to them. */
  balls: number
  multiplex: number
  onImport: (result: { balls: number; multiplex: number; cards: JugglingCard[] }) => void
}

const EXAMPLES = ['522', '441', '[43]23']

export function JugglingCardsImport({ balls, multiplex, onImport }: JugglingCardsImportProps) {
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
      <Text fw={600}>{t('cards.importSiteswap')}</Text>
      <Group gap="xs">
        <Text size="sm" c="dimmed">
          {t('cards.typeSiteswapSee')}
        </Text>
        {EXAMPLES.map((example) => (
          <Button key={example} variant="subtle" size="compact-xs" onClick={() => setText(example)}>
            {example}
          </Button>
        ))}
      </Group>
      <Group>
        <SiteswapPatternInput
          appId="cards"
          constraints={{ props: balls, multiplex }}
          value={text}
          onChange={(value) => {
            setText(value)
            setError('')
          }}
          inputProps={{
            label: undefined,
            'aria-label': t('cards.siteswapPatternImport'),
            placeholder: withExample('522'),
            onKeyDown: (event) => {
              if (event.key === 'Enter') void handleVisualize()
            },
            flex: 1,
          }}
        />
        <Button onClick={handleVisualize}>{t('cards.visualize')}</Button>
      </Group>
      {error && <Alert color={dangerColor}>{error}</Alert>}
    </Stack>
  )
}
