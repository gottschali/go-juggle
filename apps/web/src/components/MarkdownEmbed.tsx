import { Anchor, Paper, Stack, Text } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { siteswapQueries } from '../api/siteswap'
import type { EmbedKind } from '../lib/markdown'
import { readAnimatorSettings } from '../lib/animatorSettings'
import { siteswapInfoHref } from '../lib/routes'
import { AnimatorSlot } from './AnimatorSlot'
import { PatternPreview } from './PatternPreview'
import { SiteswapDiagramCard } from './SiteswapDiagramCard'
import { SiteswapInfoTable } from './SiteswapInfoTable'
import { SiteswapPatternInput } from './SiteswapPatternInput'
import { RearrangeThrowsInput, SiteswapRearrange } from './SiteswapRearrange'
import { SiteswapSwaps } from './SiteswapSwaps'
import { useTranslation } from 'react-i18next'

/** The link from an embed on to the pattern's full Siteswap Info page. */
function InfoLink({ pattern }: { pattern: string }) {
  const { t } = useTranslation()
  return (
    <Anchor component={Link} to={siteswapInfoHref(pattern)} size="sm">
      {t('help.openPatternSiteswap', { pattern })}
    </Anchor>
  )
}

/** The pattern, moving, with the way on to everything else about it. */
function AnimationEmbed({ pattern }: { pattern: string }) {
  return (
    <Stack align="center" gap="xs">
      <PatternPreview pattern={pattern} size={220} figure />
      <InfoLink pattern={pattern} />
    </Stack>
  )
}

/**
 * The 3D animator with its controls, started as the fence asks: only what
 * it wrote (`prop=club dwell=90`) differs from the embed's defaults.
 */
function AnimatorEmbed({ pattern, options }: { pattern: string; options?: string }) {
  const params = new URLSearchParams(options)
  const initial = Object.fromEntries(
    Object.entries(readAnimatorSettings(params)).filter(([key]) =>
      params.has(key === 'dwellPct' ? 'dwell' : key),
    ),
  )
  return <AnimatorSlot pattern={pattern} initial={initial} bare />
}

/** An input starting on the pattern, and the info table for whatever is typed into it. */
function SiteswapInfoEmbed({ pattern: initial }: { pattern: string }) {
  const { t } = useTranslation()
  const [pattern, setPattern] = useState(initial)
  const [debounced] = useDebouncedValue(pattern.trim(), 350)
  const { data: info } = useQuery({
    ...siteswapQueries.info(debounced),
    enabled: debounced.length > 0,
  })
  return (
    <Stack gap="sm">
      <SiteswapPatternInput value={pattern} onChange={setPattern} />
      {info?.valid ? <SiteswapInfoTable info={info} details={false} /> : null}
      {info && !info.valid ? (
        <Text size="sm" c="dimmed">
          {info.error || t('common.notValidSiteswap')}
        </Text>
      ) : null}
      {debounced ? <InfoLink pattern={debounced} /> : null}
    </Stack>
  )
}

/** A field starting on the throws, and an order of whatever is typed into it that juggles. */
function RearrangeEmbed({ throws: initial }: { throws: string }) {
  const [throws, setThrows] = useState(initial)
  return (
    <Stack gap="sm">
      <RearrangeThrowsInput value={throws} onChange={setThrows} />
      <SiteswapRearrange throws={throws} />
    </Stack>
  )
}

/**
 * A siteswap shown live inside a Markdown document, where the document's
 * fence asked for one (lib/markdown's embedKinds): its animation, its
 * ladder diagram, the info table with an input to try others, a diagram
 * whose landing sites the reader swaps, or throws put in an order that
 * juggles. Framed,
 * so it reads as something to look at or play with, not as text.
 */
export default function MarkdownEmbed({
  kind,
  pattern,
  options,
}: {
  kind: EmbedKind
  pattern: string
  /** The fence's `key=value` words as a query string, for the animator and swaps. */
  options?: string
}) {
  return (
    <Paper p="md" radius="md" my="md">
      {kind === 'animation' ? (
        <AnimationEmbed pattern={pattern} />
      ) : kind === 'animator' ? (
        <AnimatorEmbed pattern={pattern} options={options} />
      ) : kind === 'ladder' || kind === 'causal' ? (
        <SiteswapDiagramCard pattern={pattern} kind={kind} />
      ) : kind === 'swaps' ? (
        <SiteswapSwaps
          pattern={pattern}
          frozen={new URLSearchParams(options).get('frozen') === 'true'}
        />
      ) : kind === 'rearrange' ? (
        <RearrangeEmbed throws={pattern} />
      ) : (
        <SiteswapInfoEmbed pattern={pattern} />
      )}
    </Paper>
  )
}
