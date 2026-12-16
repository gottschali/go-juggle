import { Badge, Box, Checkbox, Group, Select, Text, Tooltip, UnstyledButton } from '@mantine/core'
import { useElementSize } from '@mantine/hooks'
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { Link } from 'react-router-dom'
import type { ListEntry } from '../api/types'
import { trickLabel } from '../api/tricks'
import { accentColor, achievedColor, neutralColor, themeVar } from '../colors'
import { DoneIcon, ListNoteIcon } from '../icons'
import {
  edgesAmong,
  layoutPathway,
  neighborhood,
  topologicalOrder,
  type PathwayEdge,
  type PathwayStatus,
} from '../lib/pathway'
import { trickHref } from '../lib/routes'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'

const NODE_W = 176
// Room for a two-line name and the siteswap under it.
const NODE_H = 68
const GAP_X = 24
const GAP_Y = 52
// Between the rows of one wrapped step: room for the arrowheads into the next row.
const ROW_GAP = 28
const PAD = 8
// A path longer than this is shown a neighbourhood at a time.
const LARGE_PATH = 30

const ringColor: Record<PathwayStatus, string> = {
  done: themeVar(achievedColor),
  next: themeVar(accentColor),
  later: themeVar(neutralColor),
}

const statusText: Record<PathwayStatus, string> = {
  done: 'Done',
  get next() {
    return i18next.t('list.nextUp', 'Next up')
  },
  later: 'Later',
}

/** Where a path leaves a choice, the easier trick first. */
const difficulty = (e: ListEntry) => e.trick?.difficulty

function nodeLabel(e: ListEntry) {
  if (e.trick) return trickLabel(e.trick)
  const note = e.note ?? ''
  return note.length > 48 ? `${note.slice(0, 48)}...` : note
}

/** A cubic curve from the bottom of one node to the top of the next. */
function curve(x1: number, y1: number, x2: number, y2: number) {
  const k = Math.max(20, (y2 - y1) / 2)
  return `M ${x1} ${y1} C ${x1} ${y1 + k}, ${x2} ${y2 - k}, ${x2} ${y2}`
}

/**
 * A pathway list as a layered graph, top to bottom: each item under the
 * ones it comes after, coloured by where the viewer stands (done, next up,
 * later). Nothing is locked; the colours only say where to look. For its
 * owner, `editable` turns on connection editing: pick an item, then the
 * one that should come after it; click a line to take it away, or a dashed
 * line (a prerequisite the tricks' pages suggest) to add it.
 *
 * A large path (over 30 items, like the Library of Juggling's 170 tricks)
 * is shown a neighbourhood at a time, centred on one item: the two steps
 * before it and what it unlocks, every line drawn. It starts at the first
 * item that is next up; clicking another item centres on it, clicking the
 * centred one opens it, and a search field jumps to any item. Within each
 * step the easier tricks sit to the left (`difficulty` when tricks have one).
 *
 * The list view beside it is the same information as text, in a valid
 * learning order.
 */
export function ListPathwayGraph({
  listId,
  entries,
  edges,
  suggestions = [],
  status,
  editable = false,
  onAddEdge,
  onRemoveEdge,
  tick,
}: {
  listId?: string
  entries: ListEntry[]
  edges: PathwayEdge[]
  /** Edges the owner may accept, drawn dashed while editing. */
  suggestions?: PathwayEdge[]
  status: Map<string, PathwayStatus>
  editable?: boolean
  onAddEdge?: (from: string, to: string) => void
  onRemoveEdge?: (from: string, to: string) => void
  /** The viewer's own "I can do this" ticks, on the items they can tick (those without goals). */
  tick?: {
    ticked: ReadonlySet<string>
    canTick: (entry: ListEntry) => boolean
    onTick: (itemId: string, ticked: boolean) => void
  }
}) {
  const { t } = useTranslation()
  const [picked, setPicked] = useState<string | null>(null)
  // Where the pointer is over the graph, so the connection being made follows it.
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null)
  const canvas = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (picked === null) return
    const cancel = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPicked(null)
    }
    window.addEventListener('keydown', cancel)
    return () => window.removeEventListener('keydown', cancel)
  }, [picked])
  const byId = useMemo(() => new Map(entries.map((e) => [e.id, e])), [entries])
  const large = entries.length > LARGE_PATH
  // A large path's centre: chosen, or the first item next up in learning order.
  const [chosen, setChosen] = useState<string | null>(null)
  const firstNext = useMemo(
    () =>
      topologicalOrder(entries, edges, difficulty).find((e) => status.get(e.id) === 'next')?.id ??
      entries[0]?.id ??
      null,
    [entries, edges, status],
  )
  const center = large ? (chosen !== null && byId.has(chosen) ? chosen : firstNext) : null
  const shown = useMemo(() => {
    if (center === null) return entries
    const near = neighborhood(edges, center)
    return entries.filter((e) => near.has(e.id))
  }, [entries, edges, center])
  const shownEdges = useMemo(
    () =>
      edgesAmong(
        edges,
        shown.map((e) => e.id),
      ),
    [edges, shown],
  )
  // What a shown item leads to or comes from beyond the neighbourhood.
  const hidden = (id: string) =>
    center === null
      ? 0
      : edges.filter(
          (e) =>
            (e.from === id && !shown.some((s) => s.id === e.to)) ||
            (e.to === id && !shown.some((s) => s.id === e.from)),
        ).length
  const layout = useMemo(() => layoutPathway(shown, shownEdges, difficulty), [shown, shownEdges])
  const { ref: container, width: available } = useElementSize()
  // A step wider than the space wraps into rows, each centred, so the
  // graph never scrolls sideways; a step that fits stays one row.
  const maxColumns = Math.max(1, Math.floor((available - 2 * PAD + GAP_X) / (NODE_W + GAP_X)))
  const widestLayer = Math.max(1, ...layout.layers.map((l) => l.length))
  const columns = Math.min(widestLayer, maxColumns)
  const tops: number[] = []
  let bottom = PAD
  layout.layers.forEach((layer, l) => {
    tops.push(l === 0 ? PAD : bottom + GAP_Y)
    const rows = Math.ceil(layer.length / columns)
    bottom = tops[l] + rows * NODE_H + (rows - 1) * ROW_GAP
  })
  const width = columns * NODE_W + (columns - 1) * GAP_X + 2 * PAD
  const height = bottom + PAD
  const pos = (id: string) => {
    const p = layout.place.get(id)
    if (!p) return { x: 0, y: 0 }
    const layer = layout.layers[p.layer]
    const row = Math.floor(p.index / columns)
    const inRow = Math.min(columns, layer.length - row * columns)
    const offset = (columns - inRow) / 2
    return {
      x: PAD + (offset + (p.index % columns)) * (NODE_W + GAP_X),
      y: tops[p.layer] + row * (NODE_H + ROW_GAP),
    }
  }
  const label = (id: string) => {
    const e = byId.get(id)
    return e ? nodeLabel(e) : t('list.anItem', 'an item')
  }
  const drawn = (list: PathwayEdge[]) =>
    list.filter((e) => layout.place.has(e.from) && layout.place.has(e.to))

  const line = (e: PathwayEdge) => {
    const a = pos(e.from)
    const b = pos(e.to)
    return curve(a.x + NODE_W / 2, a.y + NODE_H, b.x + NODE_W / 2, b.y)
  }

  if (entries.length === 0) return null
  return (
    <Box ref={container} miw={0} style={{ overflowX: 'auto' }} data-testid="list-pathway-graph">
      {editable ? (
        <Text size="xs" c="dimmed" mb={4} aria-live="polite">
          {picked
            ? t(
                'list.chooseWhatComesAfterLabelOrChooseItAgain',
                'Choose what comes after {{label}}, or choose it again (or press Escape) to cancel.',
                { label: label(picked) },
              )
            : t(
                'list.chooseAnItemThenTheOneThatComesAfterIt',
                'Choose an item, then the one that comes after it. Click a solid line to take it away.',
              )}
          {suggestions.length > 0 &&
            !picked &&
            t(
              'list.dashedLinesArePrerequisitesFromTheTrick',
              ' Dashed lines are prerequisites from the trick pages. Click one to add it.',
            )}
        </Text>
      ) : null}
      {center !== null ? (
        <Group gap="xs" mb={4} wrap="wrap" align="center">
          <Select
            size="xs"
            w={220}
            searchable
            aria-label={t('list.centreThePathOn', 'Centre the path on')}
            allowDeselect={false}
            data={entries.map((e) => ({ value: e.id, label: nodeLabel(e) }))}
            value={center}
            onChange={(id) => id && setChosen(id)}
          />
          <Text size="xs" c="dimmed">
            {t(
              'list.lengthOfEntriesWhatLeadsToItAndWhatIt',
              '{{length}} of {{entries}}: what leads to it and what it unlocks. Click a trick to centre on it.',
              { length: shown.length, entries: entries.length },
            )}
          </Text>
        </Group>
      ) : null}
      <Box
        ref={canvas}
        pos="relative"
        w={width}
        h={height}
        onPointerMove={(e) => {
          if (picked === null || !canvas.current) return
          const box = canvas.current.getBoundingClientRect()
          setPointer({ x: e.clientX - box.left, y: e.clientY - box.top })
        }}
        onPointerLeave={() => setPointer(null)}
      >
        <svg
          width={width}
          height={height}
          style={{
            position: 'absolute',
            inset: 0,
            // Clicks go through to the items except on a line's own hit area.
            pointerEvents: 'none',
            color: themeVar(neutralColor),
          }}
          aria-hidden={!editable}
        >
          <defs>
            <marker
              id="pathway-arrow"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
            </marker>
          </defs>
          {drawn(edges).map((e) => (
            <g key={`${e.from}>${e.to}`}>
              <path
                d={line(e)}
                fill="none"
                stroke="currentColor"
                strokeWidth={1.5}
                markerEnd="url(#pathway-arrow)"
              />
              {editable ? (
                <path
                  d={line(e)}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={14}
                  style={{ cursor: 'pointer', pointerEvents: 'stroke' }}
                  role="button"
                  tabIndex={0}
                  aria-label={t(
                    'list.takeAwayLabelAfterFrom',
                    'Take away: {{label}} after {{from}}',
                    { label: label(e.to), from: label(e.from) },
                  )}
                  onClick={() => onRemoveEdge?.(e.from, e.to)}
                  onKeyDown={(ev) => {
                    if (ev.key === 'Enter' || ev.key === ' ') {
                      ev.preventDefault()
                      onRemoveEdge?.(e.from, e.to)
                    }
                  }}
                />
              ) : null}
            </g>
          ))}
          {editable && picked !== null && pointer && layout.place.has(picked) ? (
            <path
              d={curve(pos(picked).x + NODE_W / 2, pos(picked).y + NODE_H, pointer.x, pointer.y)}
              fill="none"
              stroke={themeVar(accentColor)}
              strokeWidth={2}
              markerEnd="url(#pathway-arrow)"
              style={{ pointerEvents: 'none' }}
              data-testid="pathway-pending-edge"
            />
          ) : null}
          {editable
            ? drawn(suggestions).map((e) => (
                <g key={`s:${e.from}>${e.to}`}>
                  <path
                    d={line(e)}
                    fill="none"
                    stroke={themeVar(accentColor)}
                    strokeWidth={1.5}
                    strokeDasharray="5 4"
                    markerEnd="url(#pathway-arrow)"
                  />
                  <path
                    d={line(e)}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={14}
                    style={{ cursor: 'pointer', pointerEvents: 'stroke' }}
                    role="button"
                    tabIndex={0}
                    aria-label={t(
                      'list.addTheSuggestedConnectionLabelAfterFrom',
                      'Add the suggested connection: {{label}} after {{from}}',
                      { label: label(e.to), from: label(e.from) },
                    )}
                    onClick={() => onAddEdge?.(e.from, e.to)}
                    onKeyDown={(ev) => {
                      if (ev.key === 'Enter' || ev.key === ' ') {
                        ev.preventDefault()
                        onAddEdge?.(e.from, e.to)
                      }
                    }}
                  />
                </g>
              ))
            : null}
        </svg>
        {tick && !editable
          ? shown.filter(tick.canTick).map((entry) => {
              const { x, y } = pos(entry.id)
              // Beside the item's link rather than in it, over its bottom right corner.
              return (
                <Tooltip key={entry.id} label={t('list.iCanDoThis', 'I can do this')} withArrow>
                  <Checkbox
                    size="xs"
                    pos="absolute"
                    left={x + NODE_W - 24}
                    top={y + NODE_H - 24}
                    style={{ zIndex: 1 }}
                    aria-label={t('list.iCanDoNodeLabel', 'I can do {{nodeLabel}}', {
                      nodeLabel: nodeLabel(entry),
                    })}
                    checked={tick.ticked.has(entry.id)}
                    onChange={(e) => {
                      // The centre follows what is next up until chosen: keep
                      // it where it is, so ticking doesn't move the view away.
                      if (center !== null) setChosen(center)
                      tick.onTick(entry.id, e.currentTarget.checked)
                    }}
                  />
                </Tooltip>
              )
            })
          : null}
        {shown.map((entry) => {
          const { x, y } = pos(entry.id)
          const state = status.get(entry.id) ?? 'later'
          const selected = picked === entry.id
          const centred = center === entry.id
          const beyond = hidden(entry.id)
          const body = (
            <>
              <Group gap={4} wrap="nowrap" align="flex-start">
                {entry.trick ? null : <ListNoteIcon size={14} aria-hidden />}
                <Text size="sm" fw={500} lineClamp={2} style={{ flex: 1 }}>
                  {nodeLabel(entry)}
                </Text>
                {state === 'done' ? (
                  <DoneIcon
                    size={14}
                    color={ringColor.done}
                    role="img"
                    aria-label={t('common:done', 'Done')}
                  />
                ) : null}
              </Group>
              <Group gap={4} wrap="nowrap">
                {entry.trick?.siteswap ? (
                  <Badge variant="outline" size="xs" tt="none">
                    {entry.trick.siteswap}
                  </Badge>
                ) : null}
                {state !== 'done' && (
                  <Text size="xs" c="dimmed">
                    {statusText[state]}
                  </Text>
                )}
                {beyond > 0 ? (
                  <Text
                    size="xs"
                    c="dimmed"
                    title={t(
                      'list.connectionsOutsideThisViewCentreOnItTo',
                      'Connections outside this view: centre on it to see them',
                    )}
                  >
                    +{beyond}
                  </Text>
                ) : null}
              </Group>
            </>
          )
          const style = {
            position: 'absolute' as const,
            left: x,
            top: y,
            width: NODE_W,
            height: NODE_H,
            padding: '4px 8px',
            borderRadius: 'var(--mantine-radius-sm)',
            border: t('list.valPxSolidVal2', '{{val}}px solid {{val2}}', {
              val: state === 'next' || selected || centred ? 2 : 1,
              val2: selected || centred ? themeVar(accentColor) : ringColor[state],
            }),
            background: 'var(--mantine-color-body)',
            overflow: 'hidden',
          }
          if (editable) {
            return (
              <UnstyledButton
                key={entry.id}
                style={style}
                aria-pressed={selected}
                onClick={() => {
                  if (picked === null) setPicked(entry.id)
                  else if (picked === entry.id) setPicked(null)
                  else {
                    onAddEdge?.(picked, entry.id)
                    setPicked(null)
                  }
                }}
              >
                {body}
              </UnstyledButton>
            )
          }
          if (entry.trick) {
            return (
              <UnstyledButton
                key={entry.id}
                component={Link}
                to={trickHref(entry.trick.id, entry.trick.community ? undefined : listId)}
                style={style}
                aria-current={centred || undefined}
                onClick={(e: MouseEvent) => {
                  // In a large path, a click centres on the trick; on the centre, it opens it.
                  if (center !== null && !centred) {
                    e.preventDefault()
                    setChosen(entry.id)
                  }
                }}
              >
                {body}
              </UnstyledButton>
            )
          }
          return center !== null && !centred ? (
            <UnstyledButton key={entry.id} style={style} onClick={() => setChosen(entry.id)}>
              {body}
            </UnstyledButton>
          ) : (
            <div key={entry.id} style={style}>
              {body}
            </div>
          )
        })}
      </Box>
    </Box>
  )
}
