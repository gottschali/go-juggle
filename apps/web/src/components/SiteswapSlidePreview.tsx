import { Button, Group, Paper, Stack, Text } from '@mantine/core'
import { useReducedMotion } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { siteswapQueries, type LadderRepeat } from '../api/siteswap'
import type { Ladder } from '../api/types'
import { slidHeight } from '../lib/ladderLayout'
import { JugglingLoader } from './JugglingLoader'
import { SiteswapDiagram } from './SiteswapDiagram'
import { useTranslation } from 'react-i18next'

/** Compares a solo pattern's hand timing with its slide results, including blocked slides. */
export function SiteswapSlidePreview({
  pattern,
  failed,
  results,
}: {
  pattern: string
  failed: boolean
  results: { notation: string; span?: number }[]
}) {
  const { t } = useTranslation()
  const info = useQuery(siteswapQueries.info(pattern))
  const span = Math.max(info.data?.span ?? 0, ...results.map((result) => result.span ?? 0))
  // Give every ladder the same window, within the Go ladder's 2000-beat limit.
  const repeat: LadderRepeat = { beats: Math.min(2000, Math.max(8, 2 * span)) }
  const query = useQuery({
    ...siteswapQueries.ladder(pattern, repeat),
    enabled: !info.isPending,
    retry: false,
  })
  const model = query.data

  if (failed && (!model || !hasBlockedSlide(model))) return null

  return (
    <Paper p="sm">
      <Stack gap="md">
        {model ? (
          <AnimatedSlideLadder model={model} pattern={pattern} />
        ) : query.isPending ? (
          <JugglingLoader message={t('siteswap.drawingDiagram')} />
        ) : (
          <Text size="sm" c="dimmed">
            {t('siteswap.slidePreview.originalDiagramNot')}
          </Text>
        )}
        {results.map(({ notation }) => (
          <SlideLadder key={notation} pattern={notation} repeat={repeat} />
        ))}
      </Stack>
    </Paper>
  )
}

function hasBlockedSlide(model: Ladder): boolean {
  return (
    model.jugglers === 1 &&
    model.step === 1 &&
    model.throws.some((t) => t.label === undefined && t.height === 1)
  )
}

function AnimatedSlideLadder({ model, pattern }: { model: Ladder; pattern: string }) {
  const { t } = useTranslation()
  const reducedMotion = useReducedMotion()
  const [animation, setAnimation] = useState<{ hand: 0 | 1 } | null>(null)
  const [progress, setProgress] = useState(0)
  const hand = animation?.hand ?? 1
  const blocked = model.throws.some((t) => slidHeight(t, hand, model.step) === 0)

  useEffect(() => {
    if (!animation || reducedMotion) return
    const started = performance.now()
    let frame: number
    const tick = (now: number) => {
      const next = Math.min(1, (now - started) / 750)
      setProgress(next)
      if (next < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [animation, reducedMotion])

  const play = (hand: 0 | 1) => {
    setProgress(reducedMotion ? 1 : 0)
    setAnimation({ hand })
  }

  return (
    <Stack gap="xs">
      <Text size="sm">{t('siteswap.slidePreview.originalPattern', { pattern })}</Text>
      <Group gap="xs">
        <Button size="xs" onClick={() => play(1)}>
          {t('siteswap.slidePreview.slideLeftHand')}
        </Button>
        <Button size="xs" variant="default" onClick={() => play(0)}>
          {t('siteswap.slidePreview.slideRightHand')}
        </Button>
      </Group>
      <SiteswapDiagram
        model={model}
        firstBeat={0}
        align="start"
        label={t('siteswap.slidePreview.slidingLadderDiagram', { count: progress, pattern })}
        slide={{ hand, progress }}
      />
      {blocked ? (
        <Text size="sm" role="status">
          {t('siteswap.slidePreview.highlighted1Beat', { count: progress })}
        </Text>
      ) : null}
    </Stack>
  )
}

function SlideLadder({ pattern, repeat }: { pattern: string; repeat: LadderRepeat }) {
  const { t } = useTranslation()
  const query = useQuery(siteswapQueries.ladder(pattern, repeat))

  return (
    <Stack gap="xs">
      <Text size="sm">{t('siteswap.slidePreview.slidPattern', { pattern })}</Text>
      {query.data ? (
        <SiteswapDiagram
          model={query.data}
          firstBeat={0}
          align="start"
          label={t('siteswap.slidePreview.slidLadderDiagram', {
            pattern,
          })}
        />
      ) : query.isError ? (
        <Text size="sm" c="dimmed">
          {t('siteswap.slidePreview.diagramNotDrawn')}
        </Text>
      ) : (
        <JugglingLoader message={t('siteswap.drawingDiagram')} />
      )}
    </Stack>
  )
}
