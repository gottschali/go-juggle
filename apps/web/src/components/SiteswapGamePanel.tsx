import {
  Alert,
  Button,
  Group,
  Paper,
  Progress,
  SegmentedControl,
  SimpleGrid,
  Slider,
  Stack,
  Text,
} from '@mantine/core'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { accentColor, dangerColor, achievedColor } from '../colors'
import { PrivateIcon, ResetIcon } from '../icons'
import {
  createFreestyleGame,
  createLevelGame,
  GAME_OVER_TEXT,
  step,
  throwChar,
  throwHeight,
  type GameState,
} from '../lib/siteswapGame/engine'
import { generateLevelPattern, LEVELS, type GameLevel } from '../lib/siteswapGame/levels'
import { loadUnlockedLevel, unlockAfter } from '../lib/siteswapGame/progress'
import { SiteswapGameStage } from './SiteswapGameStage'
import { SiteswapReel } from './SiteswapReel'
import type { BeatToken } from '../lib/siteswapBeats'

type Mode = 'levels' | 'freestyle'

const FREESTYLE_KEYS = '0123456789abcdef'

/** A run in progress: the state, when it began, and the key waiting for the next beat. */
interface Run {
  state: GameState
  startedAt: number
  beatMs: number
  pending: { index: number; key: string } | null
}

/**
 * The Siteswap Game, ported from a Java game: key in each throw of a siteswap
 * on time, in levels that get faster and higher, or freestyle with any
 * throws you like. The first key starts the run and is the first throw.
 */
export default function SiteswapGamePanel() {
  const [mode, setMode] = useState<Mode>('levels')
  const [unlocked, setUnlocked] = useState(() => loadUnlockedLevel(LEVELS.length))
  const [levelIndex, setLevelIndex] = useState(0)
  const [freestyleProps, setFreestyleProps] = useState(3)
  const [freestyleBeat, setFreestyleBeat] = useState(0.7)
  // Bumped to start the same level or setup again with a fresh pattern.
  const [attempt, setAttempt] = useState(0)
  const level = LEVELS[levelIndex]

  return (
    <Stack>
      <Group justify="space-between">
        <SegmentedControl
          value={mode}
          onChange={(value) => setMode(value as Mode)}
          data={[
            { value: 'levels', label: 'Levels' },
            { value: 'freestyle', label: 'Freestyle' },
          ]}
        />
        <Button
          variant="default"
          leftSection={<ResetIcon />}
          onClick={() => setAttempt(attempt + 1)}
        >
          Restart
        </Button>
      </Group>

      {mode === 'levels' ? (
        <SimpleGrid cols={{ base: 3, sm: 9 }} spacing="xs">
          {LEVELS.map((l, i) => (
            <Button
              key={l.number}
              variant={i === levelIndex ? 'filled' : 'default'}
              disabled={l.number > unlocked}
              leftSection={l.number > unlocked ? <PrivateIcon /> : undefined}
              onClick={() => setLevelIndex(i)}
              aria-label={`Level ${l.number}, ${l.name}`}
            >
              {l.number}
            </Button>
          ))}
        </SimpleGrid>
      ) : (
        <Group grow align="flex-start">
          <Stack gap={4}>
            <Text size="sm">Balls: {freestyleProps}</Text>
            <Slider
              min={1}
              max={7}
              value={freestyleProps}
              onChange={setFreestyleProps}
              aria-label="Balls"
            />
          </Stack>
          <Stack gap={4}>
            <Text size="sm">Seconds per throw: {freestyleBeat.toFixed(2)}</Text>
            <Slider
              min={0.3}
              max={1.2}
              step={0.05}
              value={freestyleBeat}
              onChange={setFreestyleBeat}
              label={null}
              aria-label="Seconds per throw"
            />
          </Stack>
        </Group>
      )}

      <GameRun
        key={`${mode}-${levelIndex}-${freestyleProps}-${freestyleBeat}-${attempt}`}
        mode={mode}
        level={level}
        freestyleProps={freestyleProps}
        freestyleBeat={freestyleBeat}
        onComplete={() => setUnlocked(unlockAfter(level.number, LEVELS.length))}
        onNextLevel={() => setLevelIndex(levelIndex + 1)}
        onRestart={() => setAttempt(attempt + 1)}
      />
    </Stack>
  )
}

interface GameRunProps {
  mode: Mode
  level: GameLevel
  freestyleProps: number
  freestyleBeat: number
  onComplete: () => void
  onNextLevel: () => void
  onRestart: () => void
}

/** One play of a level or freestyle setup; remounted for each new one. */
function GameRun({
  mode,
  level,
  freestyleProps,
  freestyleBeat,
  onComplete,
  onNextLevel,
  onRestart,
}: GameRunProps) {
  const beatSeconds = mode === 'levels' ? level.beatSeconds : freestyleBeat
  const keys = mode === 'levels' ? levelKeys(level.chunks) : FREESTYLE_KEYS
  const [state, setState] = useState<GameState>(() =>
    mode === 'levels'
      ? createLevelGame(generateLevelPattern(level))
      : createFreestyleGame(freestyleProps),
  )
  const [beat, setBeat] = useState(0)
  const run = useRef<Run | null>(null)
  const completed = useRef(onComplete)
  useEffect(() => {
    completed.current = onComplete
  }, [onComplete])

  // The clock: each frame plays the beats that have fallen due.
  const playing = state.status === 'playing'
  useEffect(() => {
    if (!playing) return
    let frame = 0
    const tick = () => {
      const current = run.current
      if (!current) return
      const now = (performance.now() - current.startedAt) / current.beatMs
      let next = current.state
      while (next.status === 'playing' && now >= next.beat) {
        const key = current.pending?.index === next.beat ? current.pending.key : null
        next = step(next, key)
      }
      if (next !== current.state) {
        current.state = next
        setState(next)
        if (next.status === 'complete' && mode === 'levels') completed.current()
      }
      setBeat(next.status === 'playing' ? now : next.beat)
      if (next.status === 'playing') frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, mode])

  const press = useCallback(
    (key: string, at: number) => {
      if (throwHeight(key) === null) return
      const current = run.current
      if (!current) {
        // The first key starts the run and is its first throw.
        const started = step(state, key)
        run.current = { state: started, startedAt: at, beatMs: beatSeconds * 1000, pending: null }
        setState(started)
        return
      }
      if (current.state.status !== 'playing') return
      const index = Math.floor((at - current.startedAt) / current.beatMs) + 1
      // The first key of a window is the throw; later ones are ignored.
      if (current.pending?.index !== index) current.pending = { index, key }
    },
    [state, beatSeconds],
  )

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return
      if (isTextEntry(target)) return
      if (event.key === 'Escape') return onRestart()
      if (event.key.length === 1 && throwHeight(event.key) !== null) {
        event.preventDefault()
        press(event.key, event.timeStamp)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [press, onRestart])

  const reelTokens = useMemo(
    () => reelTokensFor(state.required ?? state.history),
    [state.required, state.history],
  )
  const windowProgress = playing ? (beat - (state.beat - 1)) * 100 : 0

  return (
    <Stack>
      <Group wrap="nowrap" align="stretch" gap="sm">
        <Paper p="sm" style={{ flex: 1, minWidth: 0 }}>
          <SiteswapGameStage
            state={state}
            beat={beat}
            minHeight={mode === 'freestyle' ? freestyleProps + 2 : 5}
          />
          <Progress
            value={Math.min(windowProgress, 100)}
            color={accentColor}
            size="xs"
            aria-label="Time to the next throw"
          />
        </Paper>
        <Paper p="xs" w={96} style={{ flexShrink: 0, alignSelf: 'center' }}>
          <SiteswapReel
            tokens={reelTokens}
            currentIndex={state.beat}
            rowsAbove={4}
            rowsBelow={2}
            rowHeight={44}
            slideMs={Math.min(140, beatSeconds * 400)}
          />
        </Paper>
      </Group>

      {state.status === 'ready' && (
        <Text ta="center" c="dimmed">
          {mode === 'levels'
            ? `Level ${level.number}, ${level.name}: ${level.props} balls, ${level.beatSeconds}s per throw. `
            : `${freestyleProps} balls. `}
          Press the first key to start.
        </Text>
      )}
      {state.status === 'over' && state.reason && (
        <Alert color={dangerColor} title="Game over">
          {GAME_OVER_TEXT[state.reason]}.
        </Alert>
      )}
      {state.status === 'complete' && (
        <Alert color={achievedColor} title="Level complete">
          {level.number < LEVELS.length ? 'The next level is open.' : 'You finished the game.'}
        </Alert>
      )}

      <Group justify="center" gap="xs">
        {[...keys].map((key) => (
          <Button
            key={key}
            variant="default"
            size="compact-lg"
            onPointerDown={(e) => press(key, e.timeStamp)}
            tabIndex={-1}
          >
            {key}
          </Button>
        ))}
      </Group>

      {state.status === 'complete' && level.number < LEVELS.length && (
        <Button onClick={onNextLevel}>Next level</Button>
      )}
      <Text size="sm" c="dimmed">
        Key each throw before its beat is up (the bar). A wrong key, a late one, an empty hand or
        two balls landing together ends the run. Esc restarts. Vanilla siteswaps only.
      </Text>
    </Stack>
  )
}

/** The keys a level uses: 0 up to its highest throw. */
function levelKeys(chunks: string[]): string {
  const highest = Math.max(...chunks.flatMap((c) => [...c].map((ch) => throwHeight(ch) ?? 0)))
  return Array.from({ length: highest + 1 }, (_, i) => throwChar(i)).join('')
}

/** Blank rows after the throws, so the reel's lookahead and look-back don't wrap round to the other end. */
const REEL_PADDING = 8

/**
 * The reel's tokens: the throws of a level (all of them, upcoming ones above
 * the focus) or, in freestyle, the throws made so far with the next to come
 * blank.
 */
function reelTokensFor(throws: string): BeatToken[] {
  const blank: BeatToken = { text: '', heights: [], isRest: false }
  return [
    ...[...throws].map((c) => ({ text: c, heights: [throwHeight(c) ?? 0], isRest: false })),
    ...Array.from({ length: REEL_PADDING }, () => blank),
  ]
}

/** Whether typing there is meant for the field: not a radio or checkbox, which a click leaves focused. */
function isTextEntry(target: HTMLElement): boolean {
  if (target instanceof HTMLInputElement) {
    return !['radio', 'checkbox', 'button', 'range'].includes(target.type)
  }
  return !!target.closest('textarea, select, [contenteditable]')
}
