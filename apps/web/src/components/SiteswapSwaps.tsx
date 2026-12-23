import { ActionIcon, Group, Stack, Text, Tooltip } from '@mantine/core'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { fetchSwapSites } from '../api/siteswap'
import { dangerColor } from '../colors'
import { useSwapAnimation } from '../hooks/useSwapAnimation'
import { ResetIcon } from '../icons'
import { draftLadder } from '../lib/ladderDraft'
import type { SiteswapConstraints } from '../lib/siteswapCompletions'
import { cycleProblems, isValidVanilla } from '../lib/siteswapExplorer'
import { expandBareThrow, parseVanillaThrows } from '../lib/siteswapNotation'
import { SiteswapDiagram } from './SiteswapDiagram'
import { SiteswapLink } from './SiteswapLink'
import { SiteswapPatternInput } from './SiteswapPatternInput'

// Plain async patterns of one-character throws, as the Siteswap Explorer swaps.
const constraints: SiteswapConstraints = { supports: [], height: '-24' }

/**
 * A pattern whose landing sites the reader swaps: picking two throws (or
 * their beats) swaps where they land at once, the arcs gliding to their new
 * heights, and the reset icon goes back to the pattern it started on. The
 * pattern can be changed in a field above it, unless it is `frozen`.
 *
 * The Siteswap Explorer is the full workbench, with the pattern graph and
 * the steps from one pattern to another; this is the small part of it a
 * document embeds (the ```swaps fence).
 */
export function SiteswapSwaps({ pattern, frozen = false }: { pattern: string; frozen?: boolean }) {
  const { t } = useTranslation()
  const [input, setInput] = useState(pattern)
  const start = expandBareThrow((frozen ? pattern : input).trim().toLowerCase())
  // The swapped throws, on the beats the swaps left them on, while the start
  // is the one they were swapped from.
  const [swapped, setSwapped] = useState<{ start: string; raw: string } | null>(null)
  const current = swapped?.start === start ? swapped.raw : start
  const [selection, setSelection] = useState<number[]>([])
  const [error, setError] = useState('')
  const { anim, animT, setAnim } = useSwapAnimation()

  const throws = parseVanillaThrows(current)
  const valid = throws !== null && isValidVanilla(throws)

  const reset = () => {
    setSwapped(null)
    setSelection([])
    setError('')
    setAnim(null)
  }

  const pick = async (site: number) => {
    setError('')
    if (selection.length === 0 || selection[0] === site) {
      setSelection(selection[0] === site ? [] : [site])
      return
    }
    const from = selection[0]
    setSelection([])
    try {
      const step = await fetchSwapSites(current, from, site)
      setAnim({ from, to: site, fromThrows: throws ?? [], key: `${current}-${from}-${site}` })
      setSwapped({ start, raw: step.raw })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const resetButton = (
    <Tooltip key="reset" label={t('siteswap.swaps.backTo', { pattern: start })}>
      <ActionIcon
        disabled={current === start}
        onClick={reset}
        aria-label={t('siteswap.swaps.backTo', { pattern: start })}
      >
        <ResetIcon size={18} />
      </ActionIcon>
    </Tooltip>
  )

  return (
    <Stack gap="sm">
      {frozen ? null : (
        <SiteswapPatternInput
          value={input}
          onChange={setInput}
          constraints={constraints}
          actions={[resetButton]}
        />
      )}
      {throws ? (
        <SiteswapDiagram
          model={draftLadder(throws)}
          hands={1}
          fit
          selection={selection}
          onPickSite={valid ? (site) => void pick(site) : undefined}
          problems={valid ? undefined : cycleProblems(throws)}
          anim={anim}
          animT={animT}
        />
      ) : null}
      <Group justify="space-between" wrap="nowrap" gap="xs">
        {error ? (
          <Text size="sm" c={dangerColor}>
            {error}
          </Text>
        ) : valid ? (
          <Text size="sm" c="dimmed">
            {selection.length === 0 ? t('siteswap.swaps.pickTwo') : t('siteswap.swaps.pickSecond')}
          </Text>
        ) : (
          <Text size="sm" c="dimmed">
            {t('common.notValidSiteswap')}
          </Text>
        )}
        <Group gap={4} wrap="nowrap">
          {valid ? <SiteswapLink pattern={current} /> : null}
          {/* the field holds it otherwise */}
          {frozen ? resetButton : null}
        </Group>
      </Group>
    </Stack>
  )
}
