import type { Sim } from '@gojuggle/animator-core'
import {
  Center,
  Group,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  TextInput,
  Tooltip,
  UnstyledButton,
} from '@mantine/core'
import { useLocalStorage } from '@mantine/hooks'
import { memo, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SearchIcon } from '../icons'
import { handPathColors } from '../colors'
import { LIBRARY_TILES } from '../lib/libraryTiles'
import { moveThumb, type MoveThumb } from '../lib/moveThumb'

const W = 96
const H = 56

/**
 * A move's picture, small: the hands' paths (solid holding, dashed empty)
 * and the props' paths behind them, what the move changes drawn strong
 * with arrows for the way the hands go, and the rest faint.
 */
const PathThumb = memo(function PathThumb({ thumb }: { thumb: MoveThumb }) {
  const { x0, y0, x1, y1 } = thumb.box
  const pt = ([x, y]: [number, number]) => `${(x - x0).toFixed(1)},${(y1 - y).toFixed(1)}`
  return (
    <svg
      viewBox={`0 0 ${(x1 - x0).toFixed(1)} ${(y1 - y0).toFixed(1)}`}
      width={W}
      height={H}
      aria-hidden
      style={{ display: 'block', overflow: 'hidden' }}
    >
      <g stroke={handPathColors.props} fill="none">
        {thumb.props.flatMap((runs, i) =>
          runs.map((run, j) => (
            <polyline
              key={`${i} ${j}`}
              points={run.pts.map(pt).join(' ')}
              strokeWidth={0.75}
              opacity={run.moved ? 0.6 : 0.25}
              vectorEffect="non-scaling-stroke"
            />
          )),
        )}
      </g>
      {thumb.hands.map((hand, i) => (
        <g key={i} stroke={handPathColors.hands[i]} fill="none" strokeWidth={1.5}>
          {hand.runs.map((run, j) => (
            <polyline
              key={j}
              points={run.pts.map(pt).join(' ')}
              strokeDasharray={run.holding ? undefined : '3 2'}
              opacity={run.moved ? 1 : 0.3}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {hand.arrows.map((arrow, j) => (
            <polygon
              key={`a${j}`}
              points={arrow.map(pt).join(' ')}
              fill={handPathColors.hands[i]}
              stroke="none"
            />
          ))}
        </g>
      ))}
    </svg>
  )
})

/**
 * The library's moves and modifiers as a grid of tiles, each with the
 * hands' and props' paths it gives (`preview`: the animation with it added
 * where it would go), set against the animation without it, to pick one at a
 * glance rather than by name from a long list. A tile whose move changes no
 * path (a hand pose, an elbow) shows its icon.
 * The previews are built one after another, so the grid shows at once and
 * fills in, and only once the viewer turns them on (Previews), as building
 * them all takes a while on a long pattern. For applying a whole style or modifier to the trick, use the
 * animator's own chips; this picks a move for chosen throws.
 */
export function MoveGrid({
  value,
  onChange,
  preview: previewOf,
  tempo = 4,
}: {
  /** The picked tile's id. */
  value: string
  onChange: (id: string) => void
  /**
   * The animation with the entry added, or without one for `null`; null
   * where it can't be built. Leave out for no pictures.
   */
  preview?: (id: string | null) => Sim | null
  /** Beats per second the previews' sims were built for. */
  tempo?: number
}) {
  const { t: translate } = useTranslation()
  const [query, setQuery] = useState('')
  const [thumbs, setThumbs] = useState<Record<string, MoveThumb | null>>({})
  // Building every picture takes a while on a long pattern: only when asked for.
  const [previewsOn, setPreviewsOn] = useLocalStorage({ key: 'move-previews', defaultValue: false })
  const preview = previewsOn ? previewOf : undefined
  useEffect(() => {
    if (!preview) return
    let cancelled = false
    const build = (id: string | null) => {
      try {
        return preview(id)
      } catch {
        return null
      }
    }
    const run = async () => {
      setThumbs({})
      const base = build(null)
      for (const t of LIBRARY_TILES) {
        // a turn of the event loop between each, so the page stays responsive
        await new Promise((r) => setTimeout(r))
        if (cancelled) return
        const sim = build(t.id)
        const thumb = sim
          ? moveThumb(sim, base, {
              beatDur: 1 / (tempo * (sim.unit ?? 1)),
              view: t.view,
              aspect: W / H,
            })
          : null
        setThumbs((s) => ({ ...s, [t.id]: thumb }))
      }
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [preview, tempo])

  return (
    <Stack gap="xs">
      <Group gap="sm" wrap="nowrap">
        <TextInput
          size="xs"
          flex={1}
          leftSection={<SearchIcon size={16} />}
          placeholder={translate('common.search')}
          aria-label={translate('common.search')}
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
        />
        {previewOf ? (
          <Tooltip label="Draws each move on the pattern playing; slow on a long pattern">
            <Switch
              size="xs"
              label="Previews"
              checked={previewsOn}
              onChange={(e) => setPreviewsOn(e.currentTarget.checked)}
            />
          </Tooltip>
        ) : null}
      </Group>
      <SimpleGrid minColWidth={126} spacing={6}>
        {LIBRARY_TILES.filter((tile) =>
          tile.label.toLowerCase().includes(query.trim().toLowerCase()),
        ).map((t) => {
          const on = t.id === value
          const thumb = preview && thumbs[t.id]
          const drawn = thumb && thumb.moved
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
                      {drawn ? <PathThumb thumb={thumb} /> : <t.Icon size={28} />}
                    </Center>
                  )}
                  <Group gap={4} justify="center" wrap="nowrap">
                    {(!preview || drawn) && <t.Icon size={18} />}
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
