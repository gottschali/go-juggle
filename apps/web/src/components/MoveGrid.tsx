import { drawPaths, handPaths, type Sim } from '@gojuggle/animator-core'
import {
  Center,
  Group,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Tooltip,
  UnstyledButton,
} from '@mantine/core'
import { memo, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SearchIcon } from '../icons'
import { handPathColors } from '../colors'
import { LIBRARY_TILES } from '../lib/libraryTiles'

const W = 72
const H = 44

/** A sim's hands' paths from the front, small: what a move does to them at a glance. */
const PathThumb = memo(function PathThumb({ sim, tempo }: { sim: Sim; tempo: number }) {
  const drawing = drawPaths(handPaths(sim, 1 / (tempo * (sim.unit ?? 1))), 'front')
  const { x0, y0, x1, y1 } = drawing.box
  const pt = ([x, y]: [number, number]) => `${(x - x0).toFixed(1)},${(y1 - y).toFixed(1)}`
  return (
    <svg
      viewBox={`0 0 ${(x1 - x0).toFixed(1)} ${(y1 - y0).toFixed(1)}`}
      width={W}
      height={H}
      aria-hidden
      style={{ display: 'block' }}
    >
      {drawing.hands.map((hand, i) => (
        <g key={i} stroke={handPathColors.hands[i]} fill="none" strokeWidth={1.5}>
          {hand.runs.map((run, j) => (
            <polyline
              key={j}
              points={run.pts.map(pt).join(' ')}
              strokeDasharray={run.holding ? undefined : '3 2'}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </g>
      ))}
    </svg>
  )
})

/**
 * The library's moves and modifiers as a grid of tiles, each with the
 * hands' paths it gives (`preview`: the animation with it added where it
 * would go), to pick one at a glance rather than by name from a long list.
 * The previews are built one after another, so the grid shows at once and
 * fills in. For applying a whole style or modifier to the trick, use the
 * animator's own chips; this picks a move for chosen throws.
 */
export function MoveGrid({
  value,
  onChange,
  preview,
  tempo = 4,
}: {
  /** The picked tile's id. */
  value: string
  onChange: (id: string) => void
  /** The animation with the entry added, or null where it can't be built; leave out for no pictures. */
  preview?: (id: string) => Sim | null
  /** Beats per second the previews' sims were built for. */
  tempo?: number
}) {
  const { t: translate } = useTranslation()
  const [query, setQuery] = useState('')
  const [sims, setSims] = useState<Record<string, Sim | null>>({})
  useEffect(() => {
    if (!preview) return
    let cancelled = false
    const run = async () => {
      setSims({})
      for (const t of LIBRARY_TILES) {
        // Hand orientation and prop spacing do not show in a hand path.
        if (['claw', 'penguin', 'split'].includes(t.id)) continue
        // a turn of the event loop between each, so the page stays responsive
        await new Promise((r) => setTimeout(r))
        if (cancelled) return
        let sim: Sim | null = null
        try {
          sim = preview(t.id)
        } catch {
          sim = null
        }
        setSims((s) => ({ ...s, [t.id]: sim }))
      }
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [preview])

  return (
    <Stack gap="xs">
      <TextInput
        size="xs"
        leftSection={<SearchIcon size={16} />}
        placeholder={translate('common.search')}
        aria-label={translate('common.search')}
        value={query}
        onChange={(e) => setQuery(e.currentTarget.value)}
      />
      <SimpleGrid minColWidth={126} spacing={6}>
        {LIBRARY_TILES.filter((tile) =>
          tile.label.toLowerCase().includes(query.trim().toLowerCase()),
        ).map((t) => {
          const on = t.id === value
          const sim = preview && sims[t.id]
          return (
            <Tooltip key={t.id} label={t.note} multiline w={260} disabled={!t.note} openDelay={400}>
              <UnstyledButton
                aria-pressed={on}
                aria-label={`${t.label} (${t.kind})`}
                onClick={() => onChange(t.id)}
                p="xs"
                style={{
                  borderRadius: 'var(--mantine-radius-sm)',
                  border: `1px solid ${on ? 'var(--mantine-primary-color-filled)' : 'var(--mantine-color-default-border)'}`,
                  background: on ? 'var(--mantine-primary-color-light)' : undefined,
                }}
              >
                <Stack gap={4} align="center">
                  {preview && (
                    <Center h={H}>
                      {sim ? <PathThumb sim={sim} tempo={tempo} /> : <t.Icon size={28} />}
                    </Center>
                  )}
                  <Group gap={4} justify="center" wrap="nowrap">
                    {(!preview || sim) && <t.Icon size={18} />}
                    <Text component="span" size="xs" fw={500} ta="center" lh={1.2}>
                      {t.label}
                    </Text>
                  </Group>
                </Stack>
              </UnstyledButton>
            </Tooltip>
          )
        })}
      </SimpleGrid>
    </Stack>
  )
}
