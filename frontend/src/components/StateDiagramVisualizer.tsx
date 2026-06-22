import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Drawer,
  Group,
  List,
  Popover,
  Stack,
  Table,
  Text,
  TextInput,
} from '@mantine/core'
import { useDisclosure, useHotkeys, useMediaQuery } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CellRef, DiagramCell, DiagramGrid, DiagramPath, SiteswapInfo } from '../api/types'
import styles from './StateDiagramVisualizer.module.css'

type Direction = 'up' | 'down' | 'left' | 'right'

// Above this many states the matrix is too large to render interactively;
// we fall back to a hint suggesting smaller parameters or the raw ASCII view.
const MAX_INTERACTIVE_STATES = 40

const key = (c: CellRef) => `${c.row},${c.col}`

const symGlyph = (cell: DiagramCell): string => {
  switch (cell.symbol) {
    case 'loop':
      return '↻'
    case 'throw':
      return cell.throw ?? ''
    case 'up':
      return '↑'
    case 'down':
      return '↓'
    case 'dot':
      return '·'
    default:
      return ''
  }
}

const linkGlyph = (cell: DiagramCell): string => {
  if (cell.link === 'left') return '←'
  if (cell.link === 'right') return '→'
  return ''
}

const isHome = (cell: DiagramCell) => cell.symbol === 'loop' || cell.symbol === 'dot'
const isThrow = (cell: DiagramCell) => cell.symbol === 'throw'
const hasSymbol = (cell: DiagramCell) => cell.symbol !== 'empty'

const opposite: Record<Direction, Direction> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
}

const isVertical = (dir: Direction) => dir === 'up' || dir === 'down'

const neighbour = (c: CellRef, dir: Direction): CellRef => {
  switch (dir) {
    case 'up':
      return { row: c.row - 1, col: c.col }
    case 'down':
      return { row: c.row + 1, col: c.col }
    case 'left':
      return { row: c.row, col: c.col - 1 }
    case 'right':
      return { row: c.row, col: c.col + 1 }
  }
}

// canMove follows the diagram's corridors one cell at a time: vertical moves run
// along the symbol channel (a column of non-empty cells), horizontal moves run
// along the link channel (the ←/→ connectors).
const canMove = (grid: DiagramGrid, from: CellRef, dir: Direction): boolean => {
  const n = grid.states.length
  const cell = grid.cells[from.row][from.col]
  switch (dir) {
    case 'up':
      return from.row > 0 && hasSymbol(cell) && hasSymbol(grid.cells[from.row - 1][from.col])
    case 'down':
      return from.row < n - 1 && hasSymbol(cell) && hasSymbol(grid.cells[from.row + 1][from.col])
    case 'right':
      return from.col < n - 1 && cell.link !== 'none'
    case 'left':
      return from.col > 0 && grid.cells[from.row][from.col - 1].link !== 'none'
  }
}

interface Walk {
  trail: CellRef[]
  current: CellRef | null
  start: CellRef | null
  trailSet: Set<string>
  throws: string[]
  discovered: string | null
  available: Record<Direction, boolean>
  shaking: boolean
  startAt: (c: CellRef) => void
  move: (dir: Direction) => void
  undo: () => void
  reset: () => void
}

function useDiagramWalk(grid: DiagramGrid | undefined): Walk {
  const [trail, setTrail] = useState<CellRef[]>([])
  const [moves, setMoves] = useState<Direction[]>([])
  const [shaking, setShaking] = useState(false)
  const shakeTimeout = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(shakeTimeout.current), [])

  const triggerShake = useCallback(() => {
    setShaking(false)
    requestAnimationFrame(() => setShaking(true))
    window.clearTimeout(shakeTimeout.current)
    shakeTimeout.current = window.setTimeout(() => setShaking(false), 400)
  }, [])

  const current = trail.length > 0 ? trail[trail.length - 1] : null
  const start = trail.length > 0 ? trail[0] : null

  const startAt = useCallback((c: CellRef) => {
    setTrail([c])
    setMoves([])
  }, [])

  const reset = useCallback(() => {
    setTrail([])
    setMoves([])
  }, [])

  const undo = useCallback(() => {
    setMoves((m) => (m.length ? m.slice(0, -1) : m))
    setTrail((t) => (t.length > 1 ? t.slice(0, -1) : t))
  }, [])

  const move = useCallback(
    (dir: Direction) => {
      if (!grid || !current) return
      // Reversing the previous move cancels it (→ then ← collapses to nothing).
      if (moves.length > 0 && dir === opposite[moves[moves.length - 1]]) {
        setMoves((m) => m.slice(0, -1))
        setTrail((t) => t.slice(0, -1))
        return
      }
      if (!canMove(grid, current, dir)) {
        triggerShake()
        return
      }
      const next = neighbour(current, dir)
      setMoves((m) => [...m, dir])
      setTrail((t) => [...t, next])
    },
    [grid, current, moves, triggerShake],
  )

  const trailSet = useMemo(() => new Set(trail.map(key)), [trail])

  // A throw is "used" only where the walk turns an L between a vertical and a
  // horizontal corridor at a throw cell; sliding straight through a throw cell
  // (e.g. down a column past a lower throw) does not count.
  const throws = useMemo(() => {
    if (!grid) return []
    const result: string[] = []
    for (let i = 1; i < trail.length - 1; i++) {
      const cell = grid.cells[trail[i].row][trail[i].col]
      if (!isThrow(cell)) continue
      if (isVertical(moves[i - 1]) !== isVertical(moves[i])) {
        result.push(cell.throw ?? '')
      }
    }
    return result
  }, [grid, trail, moves])

  // A cycle closes when we return to the home we started from; the collected
  // throws then spell out the discovered siteswap.
  const discovered = useMemo(() => {
    if (!grid || !current || !start || trail.length <= 1) return null
    if (current.row !== start.row || current.col !== start.col) return null
    if (!isHome(grid.cells[current.row][current.col])) return null
    return throws.join('')
  }, [grid, current, start, trail, throws])

  const available = useMemo<Record<Direction, boolean>>(() => {
    const base: Record<Direction, boolean> = { up: false, down: false, left: false, right: false }
    if (!grid || !current) return base
    const last = moves.length > 0 ? moves[moves.length - 1] : null
    for (const dir of ['up', 'down', 'left', 'right'] as Direction[]) {
      base[dir] = (last !== null && dir === opposite[last]) || canMove(grid, current, dir)
    }
    return base
  }, [grid, current, moves])

  return {
    trail,
    current,
    start,
    trailSet,
    throws,
    discovered,
    available,
    shaking,
    startAt,
    move,
    undo,
    reset,
  }
}

function HowToUse({ showKeyHints }: { showKeyHints: boolean }) {
  return (
    <Stack gap="xs">
      <Text size="sm">
        Each column and row is a juggling <em>state</em>. A bold number at the crossing of two
        states is the throw that takes you from the column state to the row state.
      </Text>
      <List size="sm" spacing={4}>
        <List.Item>
          Type a vanilla siteswap above to trace its path through the diagram.
        </List.Item>
        <List.Item>
          Click a <span className={styles.glyph}>↻</span> or <span className={styles.glyph}>·</span>{' '}
          to start walking from that state.
        </List.Item>
        <List.Item>
          Move along the corridors with the on-screen pad
          {showKeyHints ? ' or the arrow keys' : ''}. Vertical moves pick up a throw; horizontal
          moves slide you to the next state.
        </List.Item>
        <List.Item>
          Reverse a move to undo it{showKeyHints ? ' (or press Backspace)' : ''}. Return to where
          you started to complete a pattern — the first loop is a prime siteswap, longer loops are
          composite.
        </List.Item>
      </List>
    </Stack>
  )
}

interface DiagramTableProps {
  grid: DiagramGrid
  pathSet: Set<string>
  walk: Walk
}

function DiagramTable({ grid, pathSet, walk }: DiagramTableProps) {
  const beats = Array.from({ length: grid.height }, (_, i) => grid.height - 1 - i)

  return (
    <Box style={{ overflowX: 'auto' }}>
      <Table className={styles.table} withRowBorders={false} w="auto">
        <Table.Thead>
          {beats.map((beat) => (
            <Table.Tr key={`bits-${beat}`}>
              <Table.Td className={styles.corner} />
              {grid.states.map((state) => (
                <Table.Td
                  key={`${state.id}-${beat}`}
                  className={`${styles.bit} ${state.bits[beat] ? styles.bitOn : ''}`}
                >
                  {state.bits[beat] ? '1' : '0'}
                </Table.Td>
              ))}
            </Table.Tr>
          ))}
          <Table.Tr>
            <Table.Td className={styles.corner}>to ↓ / from →</Table.Td>
            {grid.states.map((state) => (
              <Table.Td key={`col-${state.id}`} className={styles.colLabel}>
                {state.label}
              </Table.Td>
            ))}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {grid.cells.map((row, r) => (
            <Table.Tr key={`row-${grid.states[r].id}`}>
              <Table.Th scope="row" className={styles.rowLabel}>
                {grid.states[r].label}
              </Table.Th>
              {row.map((cell) => {
                const k = key(cell)
                const home = isHome(cell)
                const classes = [styles.cell]
                if (isThrow(cell)) classes.push(styles.throw)
                else if (cell.symbol === 'up' || cell.symbol === 'down' || cell.link !== 'none')
                  classes.push(styles.corridor)
                if (home) classes.push(styles.home)
                if (pathSet.has(k)) classes.push(styles.onPath)
                if (walk.trailSet.has(k)) classes.push(styles.onTrail)
                if (walk.current && key(walk.current) === k) classes.push(styles.current)
                return (
                  <Table.Td
                    key={k}
                    className={classes.join(' ')}
                    role={home ? 'button' : undefined}
                    aria-label={home ? `Start at state ${grid.states[cell.row].label}` : undefined}
                    onClick={home ? () => walk.startAt(cell) : undefined}
                  >
                    <span className={styles.cellInner}>
                      <span className={styles.sym}>{symGlyph(cell)}</span>
                      <span className={styles.link}>{linkGlyph(cell)}</span>
                    </span>
                  </Table.Td>
                )
              })}
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Box>
  )
}

interface WalkControlsProps {
  walk: Walk
  discoveredInfo?: SiteswapInfo
}

function WalkControls({ walk, discoveredInfo }: WalkControlsProps) {
  const dirButton = (dir: Direction, label: string) => (
    <ActionIcon
      variant="default"
      size="lg"
      aria-label={`Move ${dir}`}
      disabled={!walk.current || !walk.available[dir]}
      onClick={() => walk.move(dir)}
    >
      {label}
    </ActionIcon>
  )

  return (
    <Stack gap="sm">
      <Group justify="space-between" align="flex-end" wrap="wrap">
        <Box className={styles.dpad}>
          <span />
          {dirButton('up', '↑')}
          <span />
          {dirButton('left', '←')}
          <ActionIcon variant="subtle" size="lg" disabled aria-hidden>
            ·
          </ActionIcon>
          {dirButton('right', '→')}
          <span />
          {dirButton('down', '↓')}
          <span />
        </Box>
        <Group gap="xs">
          <Button variant="default" size="xs" onClick={walk.undo} disabled={walk.trail.length <= 1}>
            Undo
          </Button>
          <Button variant="default" size="xs" onClick={walk.reset} disabled={walk.trail.length === 0}>
            Reset
          </Button>
        </Group>
      </Group>

      {walk.discovered !== null ? (
        <Alert color={discoveredInfo?.is_prime ? 'teal' : 'grape'} title="Pattern found">
          <Group gap="xs">
            <Text fw={700} className={styles.glyph}>
              {walk.discovered || '(empty)'}
            </Text>
            {discoveredInfo ? (
              <Badge variant="light" color={discoveredInfo.is_prime ? 'teal' : 'grape'}>
                {discoveredInfo.is_prime ? 'Prime' : 'Composite'}
              </Badge>
            ) : null}
          </Group>
          <Text size="xs" c="dimmed" mt={4}>
            Keep going to build a longer (composite) pattern, or reset to start over.
          </Text>
        </Alert>
      ) : walk.current ? (
        <Text size="xs" c="dimmed">
          Walking from a state — pick up throws and return to the start to close a pattern.
        </Text>
      ) : null}
    </Stack>
  )
}

interface StateDiagramVisualizerProps {
  grid: DiagramGrid
  pattern: string
  onPatternChange: (value: string) => void
  patternInfo?: SiteswapInfo
  path?: DiagramPath
  pathError?: boolean
  fetchInfo: (pattern: string) => Promise<SiteswapInfo>
}

export function StateDiagramVisualizer({
  grid,
  pattern,
  onPatternChange,
  patternInfo,
  path,
  pathError,
  fetchInfo,
}: StateDiagramVisualizerProps) {
  const isMobile = useMediaQuery('(max-width: 48em)')
  const showKeyHints = isMobile === false
  const [helpOpened, helpHandlers] = useDisclosure(false)
  const walk = useDiagramWalk(grid)

  useHotkeys([
    ['ArrowUp', () => walk.move('up')],
    ['ArrowDown', () => walk.move('down')],
    ['ArrowLeft', () => walk.move('left')],
    ['ArrowRight', () => walk.move('right')],
    ['Backspace', () => walk.undo()],
    ['Escape', () => walk.reset()],
  ])

  // Look up prime/composite for the pattern discovered while walking.
  const discoveredQuery = useQuery({
    queryKey: ['siteswap-info', walk.discovered],
    queryFn: () => fetchInfo(walk.discovered as string),
    enabled: !!walk.discovered,
  })
  const discoveredInfo = walk.discovered ? discoveredQuery.data : undefined

  const pathSet = useMemo(() => new Set((path?.cells ?? []).map(key)), [path])

  const propsMatch = patternInfo?.valid && patternInfo.props === grid.props
  const heightFits = (patternInfo?.max_height ?? 0) <= grid.height
  let highlightNote: string | null = null
  if (pattern.trim().length > 0 && patternInfo) {
    if (!patternInfo.valid) highlightNote = 'Not a valid siteswap.'
    else if (patternInfo.props !== grid.props)
      highlightNote = `Pattern uses ${patternInfo.props} props; this diagram shows ${grid.props}.`
    else if (!heightFits)
      highlightNote = `Increase max height to at least ${patternInfo.max_height} to show this pattern.`
    else if (pathError) highlightNote = 'Could not map this pattern onto the diagram.'
  }

  const tooLarge = grid.states.length > MAX_INTERACTIVE_STATES

  const help = <HowToUse showKeyHints={showKeyHints} />

  return (
    <Stack gap="md">
      <Group justify="space-between" align="flex-end" wrap="wrap" gap="sm">
        <TextInput
          label="Highlight a siteswap"
          placeholder="e.g. 531"
          value={pattern}
          onChange={(event) => onPatternChange(event.currentTarget.value)}
          w={{ base: '100%', xs: 220 }}
          error={highlightNote ?? undefined}
        />
        {isMobile ? (
          <>
            <Button variant="subtle" size="xs" onClick={helpHandlers.open}>
              How to use
            </Button>
            <Drawer
              opened={helpOpened}
              onClose={helpHandlers.close}
              title="How to use"
              position="bottom"
              size="auto"
            >
              {help}
            </Drawer>
          </>
        ) : (
          <Popover width={340} position="bottom-end" withArrow shadow="md">
            <Popover.Target>
              <Button variant="subtle" size="xs">
                How to use
              </Button>
            </Popover.Target>
            <Popover.Dropdown>{help}</Popover.Dropdown>
          </Popover>
        )}
      </Group>

      <Box className={styles.legend}>
        <span className={styles.legendItem}>
          <span className={styles.glyph}>↻</span> ground state
        </span>
        <span className={styles.legendItem}>
          <span className={styles.glyph}>·</span> state
        </span>
        <span className={styles.legendItem}>
          <span className={styles.glyph}>↑ ↓ ← →</span> corridor
        </span>
        <span className={styles.legendItem}>
          <Text span fw={700} className={styles.glyph}>
            5
          </Text>{' '}
          throw height
        </span>
      </Box>

      {tooLarge ? (
        <Alert color="yellow" title="Diagram too large to render">
          This diagram has {grid.states.length} states. Reduce the props or max height, or use the
          raw ASCII view below.
        </Alert>
      ) : (
        <>
          {propsMatch && heightFits && path && pattern.trim() ? (
            <Text size="sm">
              Showing the path for{' '}
              <Text span fw={700} className={styles.glyph}>
                {path.notation}
              </Text>{' '}
              ({path.throws.join(' → ')}).
            </Text>
          ) : null}

          <Box className={walk.shaking ? styles.shake : undefined}>
            <DiagramTable grid={grid} pathSet={pathSet} walk={walk} />
          </Box>

          <WalkControls walk={walk} discoveredInfo={discoveredInfo} />
        </>
      )}
    </Stack>
  )
}
