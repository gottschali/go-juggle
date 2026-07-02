import { ActionIcon, Group, Stack, Text } from '@mantine/core'
import { FlaskIcon } from '@phosphor-icons/react/dist/icons/Flask'
import { useState } from 'react'
import { enumerateCards, type JugglingCard } from '../lib/jugglingCards'
import { JugglingCardsImport } from './JugglingCardsImport'
import { JugglingCardsPalette } from './JugglingCardsPalette'
import { JugglingCardsSequence } from './JugglingCardsSequence'
import { MultiplexInput } from './MultiplexInput'
import { PropsBallPicker } from './PropsBallPicker'
import { ReferenceList, type Reference } from './ReferenceList'

const REFERENCES: Reference[] = [
  {
    id: 'bcks19',
    authors: 'S. Butler, J. Choi, K. Kim, K. Seo',
    title: 'Enumerating Multiplex Juggling Patterns',
    venue: 'J. Integer Seq. 22 (2019), Article 19.1.7',
    url: 'https://cs.uwaterloo.ca/journals/JIS/VOL22/Butler/butler12.html',
  },
]

export function JugglingCardsPanel() {
  const [balls, setBalls] = useState(3)
  const [multiplex, setMultiplex] = useState(1)
  const [expert, setExpert] = useState(false)
  const [selected, setSelected] = useState<JugglingCard[]>([])

  const cards = enumerateCards(balls, multiplex)
  const currentState = selected.length > 0 ? selected[selected.length - 1].departure : null
  const startState = selected.length > 0 ? selected[0].arrival : null

  const handleBallsChange = (value: number | string) => {
    const next = Number(value)
    setBalls(next)
    setMultiplex((m) => Math.min(m, next))
    setSelected([])
  }

  const handleMultiplexChange = (value: number | string) => {
    setMultiplex(Math.min(Number(value), balls))
    setSelected([])
  }

  const handleSelectCard = (card: JugglingCard) => {
    if (currentState !== null && card.arrival.join(',') !== currentState.join(',')) return
    setSelected((prev) => [...prev, card])
  }

  const handleImport = (result: { balls: number; multiplex: number; cards: JugglingCard[] }) => {
    setBalls(result.balls)
    setMultiplex(result.multiplex)
    setSelected(result.cards)
  }

  return (
    <Stack gap="xl">
      <Text size="sm" c="dimmed">
        Juggling cards build patterns with <i>n</i> balls, where the hand catches and throws at most{' '}
        <i>m</i> balls per beat. Each card shows an arrival grouping on the left and a departure grouping
        on the right; the bottom group (if any) drops to the hand and is re-thrown.
      </Text>

      <Group align="flex-end">
        {expert ? (
          <PropsBallPicker mode="input" label="Balls" min={1} value={balls} onChange={handleBallsChange} max={20} />
        ) : (
          <PropsBallPicker mode="picker" value={balls} onChange={handleBallsChange} max={6} />
        )}
        <MultiplexInput value={multiplex} onChange={handleMultiplexChange} max={balls} />
        <ActionIcon
          variant={expert ? 'filled' : 'default'}
          color={expert ? 'blue' : 'gray'}
          onClick={() => setExpert((v) => !v)}
          aria-label="Toggle expert mode"
          title={expert ? 'Switch to simple mode' : 'Switch to expert mode'}
        >
          <FlaskIcon size={18} />
        </ActionIcon>
      </Group>

      <Text size="sm" c="dimmed">
        {cards.length} card{cards.length === 1 ? '' : 's'} for these parameters.
      </Text>

      <JugglingCardsImport onImport={handleImport} />

      <JugglingCardsPalette
        cards={cards}
        currentState={currentState}
        startState={startState}
        onSelect={handleSelectCard}
      />

      <JugglingCardsSequence
        balls={balls}
        selected={selected}
        onReorder={setSelected}
        onRemove={(index) => setSelected((prev) => prev.filter((_, i) => i !== index))}
        onClear={() => setSelected([])}
      />

      <ReferenceList items={REFERENCES} />
    </Stack>
  )
}
