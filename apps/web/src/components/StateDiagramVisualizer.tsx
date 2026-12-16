import {
  ActionIcon,
  Alert,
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
import { useDisclosure, useHotkeys } from '@mantine/hooks'
import { useIsMobile } from '../hooks/useIsMobile'
import { useQuery } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CellRef, DiagramCell, DiagramGrid, DiagramPath, SiteswapInfo } from '../api/types'
import { SiteswapLink } from './SiteswapLink'
import styles from './StateDiagramVisualizer.module.css'
import { compositeColor, primeColor, warningColor } from '../colors'
import { CompositeIcon, PrimeIcon } from '../icons'
import { siteswapQueries } from '../api/siteswap'
import { Term } from './Term'
import { StatusMark } from './StatusMark'
import { useTranslation, Trans } from 'react-i18next'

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

// slideTo follows a corridor from one junction to the next in a single move.
// From a home (·/↻) a vertical move slides down/up the column to the next throw;
// from a throw a horizontal move slides along the row to the state's home (·).
// It returns every cell crossed (including the destination), or null if the move
// is not possible - so the walk can never stop mid-corridor.
const slideTo = (grid: DiagramGrid, from: CellRef, dir: Direction): CellRef[] | null => {
  const n = grid.states.length
  const inBounds = (c: CellRef) => c.row >= 0 && c.row < n && c.col >= 0 && c.col < n
  const start = grid.cells[from.row][from.col]
  const cells: CellRef[] = []
  let pos = neighbour(from, dir)

  if (isVertical(dir)) {
    // Throws are made from a state's home (or by continuing past a throw to a
    // higher one); the stop is always the next throw in the column.
    if (!isHome(start) && !isThrow(start)) return null
    while (inBounds(pos)) {
      const cell = grid.cells[pos.row][pos.col]
      cells.push(pos)
      if (isThrow(cell) || isHome(cell)) return cells
      if (cell.symbol === 'up' || cell.symbol === 'down') {
        pos = neighbour(pos, dir)
        continue
      }
      return null
    }
    return null
  }

  // Horizontal moves travel from a throw to the destination state's home; they
  // are only valid in the direction of the diagonal.
  if (!isThrow(start)) return null
  const needRight = from.col < from.row
  if ((dir === 'right') !== needRight) return null
  while (inBounds(pos)) {
    const cell = grid.cells[pos.row][pos.col]
    cells.push(pos)
    if (isHome(cell)) return cells
    if (cell.link !== 'none' || cell.symbol === 'up' || cell.symbol === 'down' || isThrow(cell)) {
      pos = neighbour(pos, dir)
      continue
    }
    return null
  }
  return null
}

interface Leg {
  dir: Direction
  cells: CellRef[]
}

interface Walk {
  start: CellRef | null
  current: CellRef | null
  trailSet: Set<string>
  throws: string[]
  discovered: string | null
  available: Record<Direction, boolean>
  canReset: boolean
  shaking: boolean
  startAt: (c: CellRef) => void
  move: (dir: Direction) => void
  undo: () => void
  reset: () => void
}

function useDiagramWalk(grid: DiagramGrid): Walk {
  const [start, setStart] = useState<CellRef | null>(null)
  const [legs, setLegs] = useState<Leg[]>([])
  const [shaking, setShaking] = useState(false)
  const shakeTimeout = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(shakeTimeout.current), [])

  const triggerShake = useCallback(() => {
    setShaking(false)
    requestAnimationFrame(() => setShaking(true))
    window.clearTimeout(shakeTimeout.current)
    shakeTimeout.current = window.setTimeout(() => setShaking(false), 400)
  }, [])

  const trail = useMemo<CellRef[]>(() => {
    if (!start) return []
    return [start, ...legs.flatMap((leg) => leg.cells)]
  }, [start, legs])

  const current = trail.length > 0 ? trail[trail.length - 1] : null

  const startAt = useCallback((c: CellRef) => {
    setStart(c)
    setLegs([])
  }, [])

  const reset = useCallback(() => {
    setStart(null)
    setLegs([])
  }, [])

  const undo = useCallback(() => {
    setLegs((l) => (l.length ? l.slice(0, -1) : l))
  }, [])

  const move = useCallback(
    (dir: Direction) => {
      if (!current) return
      // Reversing the previous slide cancels it.
      if (legs.length > 0 && dir === opposite[legs[legs.length - 1].dir]) {
        setLegs((l) => l.slice(0, -1))
        return
      }
      const cells = slideTo(grid, current, dir)
      if (!cells) {
        triggerShake()
        return
      }
      setLegs((l) => [...l, { dir, cells }])
    },
    [grid, current, legs, triggerShake],
  )

  const trailSet = useMemo(() => new Set(trail.map(key)), [trail])

  // A throw is used whenever the walk commits a horizontal leg, departing from
  // the throw cell it currently sits on.
  const throws = useMemo(() => {
    if (!start) return []
    const result: string[] = []
    let prev = start
    for (const leg of legs) {
      if (!isVertical(leg.dir)) {
        const cell = grid.cells[prev.row][prev.col]
        if (isThrow(cell)) result.push(cell.throw ?? '')
      }
      prev = leg.cells[leg.cells.length - 1]
    }
    return result
  }, [grid, start, legs])

  // The pattern closes when the walk returns to the home it started from.
  const discovered = useMemo(() => {
    if (!start || !current || legs.length === 0) return null
    if (current.row !== start.row || current.col !== start.col) return null
    if (!isHome(grid.cells[current.row][current.col])) return null
    return throws.join('')
  }, [grid, start, current, legs, throws])

  const available = useMemo<Record<Direction, boolean>>(() => {
    const base: Record<Direction, boolean> = { up: false, down: false, left: false, right: false }
    if (!current) return base
    const last = legs.length > 0 ? legs[legs.length - 1].dir : null
    for (const dir of ['up', 'down', 'left', 'right'] as Direction[]) {
      base[dir] = (last !== null && dir === opposite[last]) || slideTo(grid, current, dir) !== null
    }
    return base
  }, [grid, current, legs])

  return {
    start,
    current,
    trailSet,
    throws,
    discovered,
    available,
    canReset: start !== null,
    shaking,
    startAt,
    move,
    undo,
    reset,
  }
}

function HowToUse({ showKeyHints }: { showKeyHints: boolean }) {
  const { t } = useTranslation()
  return (
    <Stack gap="xs">
      <Text size="sm">
        <Trans i18nKey="stateGraph.eachColumnAndRowIsAJugglingStateABold">
          Each column and row is a juggling <em>state</em>. A bold number at the crossing of two
          states is the throw that takes you from the column state to the row state.
        </Trans>
      </Text>
      <List size="sm" spacing={4}>
        <List.Item>
          {t(
            'stateGraph.typeAVanillaSiteswapAboveToTraceItsPath',
            'Type a vanilla siteswap above to trace its path through the diagram.',
          )}
        </List.Item>
        <List.Item>
          <Trans i18nKey="stateGraph.clickAOrToStartWalkingFromThatState">
            Click a <span className={styles.glyph}>↻</span> or{' '}
            <span className={styles.glyph}>·</span> to start walking from that state.
          </Trans>
        </List.Item>
        <List.Item>
          {t(
            'stateGraph.stateWalkMoveInstruction',
            'Each move jumps to the next junction{{hints}}: go up/down to pick a throw, then left/right to travel to the next state.',
            { hints: showKeyHints ? ' (arrow keys or the pad)' : '' },
          )}
        </List.Item>
        <List.Item>
          {t(
            'stateGraph.stateWalkUndoInstruction',
            'Reverse a move to undo it{{hint}}. Return to where you started to complete a pattern. The first loop is a prime siteswap, and longer loops are composite.',
            { hint: showKeyHints ? ' or press Backspace' : '' },
          )}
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
  const { t } = useTranslation()
  const beats = Array.from({ length: grid.height }, (_, i) => grid.height - 1 - i)

  return (
    <Box style={{ overflowX: 'auto' }}>
      <Table className={styles.table} withRowBorders={false} w="auto">
        <Table.Thead>
          {beats.map((beat) => (
            <Table.Tr key={`bits-${beat}`}>
              <Table.Td className={styles.corner} />
              {/* A state's bits head its column as much as its label does. */}
              {grid.states.map((state) => (
                <Table.Th
                  key={`${state.id}-${beat}`}
                  scope="col"
                  className={`${styles.bit} ${state.bits[beat] ? styles.bitOn : ''}`}
                >
                  {state.bits[beat] ? '1' : '0'}
                </Table.Th>
              ))}
            </Table.Tr>
          ))}
          <Table.Tr>
            <Table.Th className={styles.corner}>{t('stateGraph.toFrom', 'to ↓ / from →')}</Table.Th>
            {grid.states.map((state) => (
              <Table.Th key={`col-${state.id}`} scope="col" className={styles.colLabel}>
                {state.label}
              </Table.Th>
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
                    aria-label={
                      home
                        ? t('stateGraph.startAtStateLabel', 'Start at state {{label}}', {
                            label: grid.states[cell.row].label,
                          })
                        : undefined
                    }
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
  onReset: () => void
  discoveredInfo?: SiteswapInfo
}

function WalkControls({ walk, onReset, discoveredInfo }: WalkControlsProps) {
  const { t } = useTranslation()
  const dirButton = (dir: Direction, label: string) => (
    <ActionIcon
      variant="default"
      size="lg"
      aria-label={t('stateGraph.moveDir', 'Move {{dir}}', { dir })}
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
          <ActionIcon size="lg" disabled aria-hidden>
            ·
          </ActionIcon>
          {dirButton('right', '→')}
          <span />
          {dirButton('down', '↓')}
          <span />
        </Box>
        <Group gap="xs">
          <Button variant="default" size="xs" onClick={walk.undo} disabled={!walk.canReset}>
            {t('shared.undo', 'Undo')}
          </Button>
          <Button variant="default" size="xs" onClick={onReset} disabled={!walk.canReset}>
            {t('shared.reset', 'Reset')}
          </Button>
        </Group>
      </Group>

      {walk.discovered !== null ? (
        <Alert
          color={discoveredInfo?.is_prime ? primeColor : compositeColor}
          title={t('stateGraph.patternFound', 'Pattern found')}
        >
          <Group gap="xs">
            <Text fw={700} className={styles.glyph}>
              {walk.discovered ? (
                <SiteswapLink pattern={walk.discovered} />
              ) : (
                t('stateGraph.empty', '(empty)')
              )}
            </Text>
            {discoveredInfo ? (
              <StatusMark
                icon={discoveredInfo.is_prime ? PrimeIcon : CompositeIcon}
                color={discoveredInfo.is_prime ? primeColor : compositeColor}
              >
                {discoveredInfo.is_prime
                  ? t('shared.prime', 'Prime')
                  : t('stateGraph.composite', 'Composite')}
              </StatusMark>
            ) : null}
          </Group>
          <Text size="xs" c="dimmed" mt={4}>
            {t(
              'stateGraph.keepGoingToBuildALongerCompositePattern',
              'Keep going to build a longer (composite) pattern, or reset to start over.',
            )}
          </Text>
        </Alert>
      ) : walk.current ? (
        <Text size="xs" c="dimmed">
          {t(
            'stateGraph.walkingFromAStatePickUpThrowsAndReturnTo',
            'Walking from a state - pick up throws and return to the start to close a pattern.',
          )}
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
  const { t } = useTranslation()
  const isMobile = useIsMobile()
  const showKeyHints = !isMobile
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

  // Reset clears both the walk and the highlighted siteswap input.
  const handleReset = useCallback(() => {
    walk.reset()
    onPatternChange('')
  }, [walk, onPatternChange])

  // Look up prime/composite for the pattern discovered while walking.
  const discoveredQuery = useQuery({
    ...siteswapQueries.info(walk.discovered ?? ''),
    // The fetcher is injected, so only the key comes from the factory.
    queryFn: () => fetchInfo(walk.discovered as string),
    enabled: !!walk.discovered,
  })
  const discoveredInfo = walk.discovered ? discoveredQuery.data : undefined

  const pathSet = useMemo(() => new Set((path?.cells ?? []).map(key)), [path])

  const propsMatch = patternInfo?.valid && patternInfo.props === grid.props
  const heightFits = (patternInfo?.max_height ?? 0) <= grid.height
  let highlightNote: string | null = null
  if (pattern.trim().length > 0 && patternInfo) {
    if (!patternInfo.valid) highlightNote = t('shared.notAValidSiteswap', 'Not a valid siteswap.')
    else if (patternInfo.props !== grid.props)
      highlightNote = t(
        'stateGraph.patternUsesPropsThisDiagramShowsGrid',
        'Pattern uses {{props}} props; this diagram shows {{grid}}.',
        { props: patternInfo.props, grid: grid.props },
      )
    else if (!heightFits)
      highlightNote = t(
        'stateGraph.increaseMaxHeightToAtLeastMaxHeightTo',
        'Increase max height to at least {{max_height}} to show this pattern.',
        { max_height: patternInfo.max_height },
      )
    else if (pathError)
      highlightNote = t(
        'stateGraph.couldNotMapThisPatternOntoTheDiagram',
        'Could not map this pattern onto the diagram.',
      )
  }

  const tooLarge = grid.states.length > MAX_INTERACTIVE_STATES

  const help = <HowToUse showKeyHints={showKeyHints} />

  return (
    <Stack gap="md">
      <Group justify="space-between" align="flex-end" wrap="wrap" gap="sm">
        <TextInput
          label={t('stateGraph.highlightASiteswap', 'Highlight a siteswap')}
          placeholder={t('shared.eg531', 'e.g. 531')}
          value={pattern}
          onChange={(event) => onPatternChange(event.currentTarget.value)}
          w={{ base: '100%', xs: 220 }}
          error={highlightNote ?? undefined}
        />
        {isMobile ? (
          <>
            <Button variant="subtle" size="xs" onClick={helpHandlers.open}>
              {t('stateGraph.howToUse', 'How to use')}
            </Button>
            <Drawer
              opened={helpOpened}
              onClose={helpHandlers.close}
              title={t('stateGraph.howToUse', 'How to use')}
              position="bottom"
              size="auto"
            >
              {help}
            </Drawer>
          </>
        ) : (
          <Popover width={340} position="bottom-end">
            <Popover.Target>
              <Button variant="subtle" size="xs">
                {t('stateGraph.howToUse', 'How to use')}
              </Button>
            </Popover.Target>
            <Popover.Dropdown>{help}</Popover.Dropdown>
          </Popover>
        )}
      </Group>

      <Box className={styles.legend}>
        <span className={styles.legendItem}>
          <span className={styles.glyph}>↻</span>{' '}
          <Term id="ground-state">{t('stateGraph.groundState', 'ground state')}</Term>
        </span>
        <span className={styles.legendItem}>
          <span className={styles.glyph}>·</span>{' '}
          <Term id="state">{t('stateGraph.state', 'state')}</Term>
        </span>
        <span className={styles.legendItem}>
          <Trans i18nKey="stateGraph.corridor">
            <span className={styles.glyph}>↑ ↓ ← →</span> corridor
          </Trans>
        </span>
        <span className={styles.legendItem}>
          <Trans i18nKey="stateGraph.throwHeight">
            <Text span fw={700} className={styles.glyph}>
              5
            </Text>{' '}
            throw height
          </Trans>
        </span>
      </Box>

      {tooLarge ? (
        <Alert
          color={warningColor}
          title={t('stateGraph.diagramTooLargeToRender', 'Diagram too large to render')}
        >
          {t(
            'stateGraph.thisDiagramHasLengthStatesReduceTheProps',
            'This diagram has {{length}} states. Reduce the props or max height, or use the raw ASCII view below.',
            { length: grid.states.length },
          )}
        </Alert>
      ) : (
        <>
          {propsMatch && heightFits && path && pattern.trim() ? (
            <Text size="sm">
              {t('stateGraph.showingThePathFor', 'Showing the path for')}{' '}
              <SiteswapLink pattern={path.notation} /> ({path.throws.join(' → ')}
              ).
            </Text>
          ) : null}

          <Box className={walk.shaking ? styles.shake : undefined}>
            <DiagramTable grid={grid} pathSet={pathSet} walk={walk} />
          </Box>

          <WalkControls walk={walk} onReset={handleReset} discoveredInfo={discoveredInfo} />
        </>
      )}
    </Stack>
  )
}
