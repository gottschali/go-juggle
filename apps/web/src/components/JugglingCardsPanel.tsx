import { Group, Stack, Text } from '@mantine/core'
import { useEffect, useState } from 'react'
import { enumerateCards, type JugglingCard } from '../lib/jugglingCards'
import { cardsFromSiteswap } from '../lib/jugglingCardsSiteswap'
import { JugglingCardsImport } from './JugglingCardsImport'
import { JugglingCardsPalette } from './JugglingCardsPalette'
import { JugglingCardsSequence } from './JugglingCardsSequence'
import { MultiplexInput } from './MultiplexInput'
import { PropsBallPicker } from './PropsBallPicker'
import { ReferenceList, type Reference } from './ReferenceList'
import { useUrlState } from '../lib/urlState'
import { useTranslation, Trans } from 'react-i18next'
import i18next from 'i18next'

const REFERENCES: Reference[] = [
  {
    id: 'bcks19',
    get authors() {
      return i18next.t('jugglingCards.sButlerJChoiKKimKSeo', 'S. Butler, J. Choi, K. Kim, K. Seo')
    },
    get title() {
      return i18next.t(
        'jugglingCards.enumeratingMultiplexJugglingPatterns',
        'Enumerating Multiplex Juggling Patterns',
      )
    },
    get venue() {
      return i18next.t(
        'jugglingCards.jIntegerSeq222019Article1917',
        'J. Integer Seq. 22 (2019), Article 19.1.7',
      )
    },
    url: 'https://cs.uwaterloo.ca/journals/JIS/VOL22/Butler/butler12.html',
  },
]

export default function JugglingCardsPanel() {
  const { t } = useTranslation()
  // A deep link (?pattern=, from Siteswap Info) opens with its cards; editing
  // them doesn't write back, the cards are not a pattern until they close.
  const [linkedPattern] = useUrlState('pattern')
  const [balls, setBalls] = useState(3)
  const [multiplex, setMultiplex] = useState(1)
  const [selected, setSelected] = useState<JugglingCard[]>([])

  // Reads the `?pattern=` query param (used when linking here from the
  // Siteswap Info page) into initial card state. Parsing runs in the
  // siteswap WASM module, hence async and effect-driven rather than a
  // synchronous useState initializer.
  useEffect(() => {
    const pattern = linkedPattern
    if (!pattern) return
    let cancelled = false
    cardsFromSiteswap(pattern).then((result) => {
      if (cancelled || 'error' in result) return
      setBalls(result.balls)
      setMultiplex(result.multiplex)
      setSelected(result.cards)
    })
    return () => {
      cancelled = true
    }
    // Only the initial deep link matters; later changes (e.g.
    // navigating within the app) shouldn't reset in-progress editing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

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
        <Trans i18nKey="jugglingCards.jugglingCardsBuildPatternsWithNBalls">
          Juggling cards build patterns with <i>n</i> balls, where the hand catches and throws at
          most <i>m</i> balls per beat. Each card shows an arrival grouping on the left and a
          departure grouping on the right; the bottom group (if any) drops to the hand and is
          re-thrown.
        </Trans>
      </Text>

      <Group align="flex-end">
        <PropsBallPicker mode="picker" value={balls} onChange={handleBallsChange} max={6} />
        <MultiplexInput value={multiplex} onChange={handleMultiplexChange} max={balls} />
      </Group>

      <Text size="sm" c="dimmed">
        {t('shared.countCardsForTheseParameters', {
          defaultValue_one: '{{count}} card for these parameters.',
          defaultValue_other: '{{count}} cards for these parameters.',
          count: cards.length,
        })}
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
        multiplex={multiplex}
        selected={selected}
        onReorder={setSelected}
        onRemove={(index) => setSelected((prev) => prev.filter((_, i) => i !== index))}
        onClear={() => setSelected([])}
      />

      <ReferenceList items={REFERENCES} />
    </Stack>
  )
}
