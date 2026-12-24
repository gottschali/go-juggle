import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Box,
  Button,
  Center,
  Checkbox,
  Group,
  Loader,
  Paper,
  SegmentedControl,
  SimpleGrid,
  Slider,
  Stack,
  Switch,
  Text,
  Tooltip,
  VisuallyHidden,
} from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  lazy,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { gameQueries, raiseGameRecords } from '../api/game'
import { siteswapQueries } from '../api/siteswap'
import type { BeatToken } from '../api/types'
import { accentColor, achievedColor, dangerColor, neutralColor, themeVar } from '../colors'
import {
  ExitFullscreenIcon,
  LifeIcon,
  MilestoneIcon,
  StreakIcon,
  FullscreenIcon,
  InfinityIcon,
  MetronomeIcon,
  NoticeIcon,
  PauseIcon,
  PlayIcon,
  PrivateIcon,
  ResetIcon,
  StateGraphIcon,
} from '../icons'
import { resumeAudio } from '../lib/beatAudio'
import { ballCount, isValidVanilla } from '../lib/siteswapExplorer'
import { parseVanillaThrows, throwToChar } from '../lib/siteswapNotation'
import {
  createGame,
  endEarly,
  endWrongSide,
  GAME_OVER_TEXT,
  indexGraph,
  INPUT_WINDOW,
  requiredAt,
  step,
  throwHeight,
  validHeights,
  type GameState,
  type Requirement,
  type WalkGraph,
} from '../lib/siteswapGame/engine'
import {
  generateLevelPattern,
  hardcoreAssist,
  levelAssist,
  LEVELS,
  type Assist,
  type GameLevel,
} from '../lib/siteswapGame/levels'
import { failureDiagram } from '../lib/siteswapGame/failure'
import { tick } from '../lib/siteswapGame/metronome'
import {
  adoptRecords,
  loadCleared,
  loadHardcoreBest,
  LESSONS,
  loadLessons,
  loadUnlockedLevel,
  recordCleared,
  recordHardcore,
  saveLessons,
  unlockAfter,
} from '../lib/siteswapGame/progress'
import { describeLevel, type Achievement } from '../lib/siteswapGame/share'
import { useUrlState } from '../lib/urlState'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { useIsMobile } from '../hooks/useIsMobile'
import { Confetti } from './Confetti'
import { GameCongratulations } from './GameCongratulations'
import { Term } from './Term'
import { clearLevel, loseLife, MAX_LIVES, startLives } from '../lib/siteswapGame/lives'
import {
  HAND_LINE,
  hasTouch,
  heightToY,
  startsOnWrongSide,
  swipeHeight,
} from '../lib/siteswapGame/swipe'
import { SwipeScale, SwipeZones } from './GameSwipeOverlays'
import { DemoCue, HoleCue } from './GameTutorial'
import {
  DEMO_MAX_HEIGHT,
  DEMO_PATTERN,
  DEMO_THROW,
  FIRST_THROWS,
  TIMING_THROWS,
} from '../lib/siteswapGame/lessons'
import { neighbourhood, walkPattern, type StateGraphData } from '../lib/siteswapStateGraph'
import { PropsBallPicker } from './PropsBallPicker'
import { SiteswapDiagram } from './SiteswapDiagram'
import { draftLadder } from '../lib/ladderDraft'
import { SiteswapGameStage } from './SiteswapGameStage'
import { SiteswapLink } from './SiteswapLink'
import { SiteswapPatternInput } from './SiteswapPatternInput'
import type { SiteswapConstraints } from '../lib/siteswapCompletions'
import { SiteswapReel } from './SiteswapReel'
import { ShortcutHint } from './ShortcutHint'
import { StatusMark } from './StatusMark'
import { Trans, useTranslation } from 'react-i18next'
import { withColon } from '../lib/translationText'

// The graph view pulls in the force layout, so it loads only when asked for.
const SiteswapStateGraph = lazy(() =>
  import('./SiteswapStateGraph').then((m) => ({ default: m.SiteswapStateGraph })),
)

const MODES = ['levels', 'freestyle', 'pattern'] as const
type Mode = (typeof MODES)[number]

const MODE_HELP: Record<Mode, { label: string; help: string }> = {
  levels: {
    label: 'Levels',
    help: 'Clear the levels one after the other: more balls and a quicker pace each time.',
  },
  freestyle: {
    label: 'Freestyle',
    help: 'Practice and explore with no pattern to follow. Every loop you close is a pattern you juggled.',
  },
  pattern: {
    label: 'Pattern',
    help: 'Pick the siteswap yourself and play it once or on a loop. It can also play itself.',
  },
}
const MODE_OPTIONS = MODES.map((value) => ({
  value,
  label: (
    <Tooltip label={MODE_HELP[value].help} multiline w={220}>
      <span>{MODE_HELP[value].label}</span>
    </Tooltip>
  ),
}))

const INTRO_KEYS = {
  levels: 'game.introLevels',
  freestyle: 'game.introFreestyle',
  pattern: 'game.introPattern',
} as const

/** The keys that start a run again, whatever its state. */
const RESTART_KEYS = ['Esc', 'Enter']

/** The highest throw the graph (and the keypad) has: 15, f. */
const GRAPH_MAX_HEIGHT = 15
const gameConstraints: SiteswapConstraints = { height: `-${GRAPH_MAX_HEIGHT}` }
/** How far from the current state the advanced graph reaches, in throws. */

const HINTS = [
  { value: '0', label: 'No hints', help: 'Nothing but the throws asked for and the clock.' },
  {
    value: '1',
    label: 'Timing',
    help: 'Adds a bar for the time to the next throw. A key counts only in its coloured part: before that it is too early.',
  },
  {
    value: '2',
    label: 'Valid throws',
    help: 'Also lights up the keys that are possible from where you are in the state graph.',
  },
  {
    value: '3',
    label: 'Only valid',
    help: 'Also turns off the keys that are not possible, so a wrong key does nothing.',
  },
]
const HINT_OPTIONS = HINTS.map(({ value, label, help }) => ({
  value,
  label: (
    <Tooltip label={help} multiline w={220}>
      <span>{label}</span>
    </Tooltip>
  ),
}))

/** What a run is played with: its graph and what it asks for. */
interface Setup {
  props: number
  maxHeight: number
  required: Requirement | null
  beatSeconds: number
}

/** A run in progress: the state, when it began, and the key waiting for the next beat. */
interface Run {
  state: GameState
  startedAt: number
  beatMs: number
  pending: { index: number; key: string } | null
}

/**
 * The Siteswap Game: key in each throw of a siteswap on time. Levels get
 * faster and higher; freestyle takes any throws the state graph allows and
 * collects the patterns you close; pattern is any siteswap you give it, once
 * or on a loop, as a trainer. Hints (a timing window, the valid throws, only
 * valid input) ease the way, a metronome ticks the beats, and the optional
 * state graph shows where in it you are. Touch: swipe up from the throwing
 * hand's side.
 */
export default function SiteswapGamePanel() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const { mode: modeParam } = useParams()
  // The pattern is in the address, to share it: the link opens Pattern with it.
  const [patternText, setPatternText] = useUrlState('pattern', '97531')
  const linkedPattern = new URLSearchParams(location.search).has('pattern')
  // The mode is the end of the address: /apps/game/pattern. Without one, a pattern link opens Pattern.
  const mode: Mode = MODES.includes(modeParam as Mode)
    ? (modeParam as Mode)
    : linkedPattern
      ? 'pattern'
      : 'levels'
  const [unlocked, setUnlocked] = useState(() => loadUnlockedLevel(LEVELS.length))
  const [levelIndex, setLevelIndex] = useState(0)
  const [touch] = useState(hasTouch)
  // The lessons before level 1: watch, the first throws without a clock, a few throws on the beat.
  const [lesson, setLesson] = useState(() => loadLessons(LEVELS.length))
  const [cleared, setCleared] = useState(() => loadCleared(LEVELS.length))
  const [hardcoreBest, setHardcoreBest] = useState(() => loadHardcoreBest(LEVELS.length))
  // Hardcore: a failed level costs a life and is tried again; with the last
  // one gone, the run starts again from level 1 (lib/siteswapGame/lives).
  const [hardcore, setHardcore] = useState(false)
  const [lives, setLives] = useState(startLives)
  // The attempt just failed; the life goes as the next attempt starts, so
  // the game over message and the hearts count from the same number.
  const [hardcoreFailed, setHardcoreFailed] = useState(false)
  const [confetti, setConfetti] = useState(0)
  // Signed in, the records also live in the account, to follow the player to other devices.
  const me = useCurrentUser()
  const queryClient = useQueryClient()
  const accountRecords = useQuery({ ...gameQueries.records(), enabled: !!me.data })
  const raiseRecords = useMutation({
    mutationFn: raiseGameRecords,
    onSuccess: (records) => queryClient.setQueryData(gameQueries.records().queryKey, records),
  })
  const pushRecords = () =>
    me.data &&
    raiseRecords.mutate({
      clearedLevel: loadCleared(LEVELS.length),
      hardcoreBest: loadHardcoreBest(LEVELS.length),
    })
  const account = accountRecords.data
  const clearedShown = Math.max(cleared, account?.clearedLevel ?? 0)
  const hardcoreShown = Math.max(hardcoreBest, account?.hardcoreBest ?? 0)
  useEffect(() => {
    if (!account) return
    const merged = adoptRecords(account, LEVELS.length)
    if (merged.clearedLevel > account.clearedLevel || merged.hardcoreBest > account.hardcoreBest) {
      raiseRecords.mutate(merged)
    }
    // Once for each answer of the account; the mutation object is not a dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account])
  const [levelDone, setLevelDone] = useState(false)
  const [achievement, setAchievement] = useState<Achievement | null>(null)
  const [levelPattern, setLevelPattern] = useState(() => generateLevelPattern(LEVELS[0]))
  const [freestyleProps, setFreestyleProps] = useState(3)
  const [loop, setLoop] = useState(true)
  const [beatSeconds, setBeatSeconds] = useState(0.7)
  const [assistChoice, setAssistChoice] = useState<Assist | null>(null)
  const [metronome, setMetronome] = useState(false)
  // Pattern mode only: the game plays the pattern itself, as an animation with a metronome.
  const [watch, setWatch] = useState(false)
  // Phones only: the run fills the screen.
  const [immersive, setImmersive] = useState(false)
  const [advanced, setAdvanced] = useState(false)
  // Bumped to start the same level or setup again.
  const [attempt, setAttempt] = useState(0)

  const [debouncedPattern] = useDebouncedValue(patternText, 350)
  const level = LEVELS[levelIndex]

  const patternThrows = parseVanillaThrows(debouncedPattern)
  const patternValid = patternThrows !== null && isValidVanilla(patternThrows)
  const patternTooHigh = patternValid && Math.max(...patternThrows) > GRAPH_MAX_HEIGHT

  const guided = mode === 'levels' && !hardcore && lesson < LESSONS
  const demo = guided && lesson === 0
  const firstThrows = guided && lesson === 1
  // Which of the first throws the second lesson is at.
  const [sub, setSub] = useState(0)
  const paced = firstThrows ? FIRST_THROWS[sub] : undefined
  const timing = guided && lesson === 2
  const goToLesson = (next: number) => {
    setSub(0)
    saveLessons(next)
    setLesson(next)
  }
  const finishTutorial = () => goToLesson(LESSONS)

  const setup = useMemo((): Setup | null => {
    if (demo) {
      // 3s, a 441 and a 55500, played by the game.
      return {
        props: 3,
        maxHeight: DEMO_MAX_HEIGHT,
        required: { throws: DEMO_PATTERN, loop: false },
        beatSeconds: 0.9,
      }
    }
    if (firstThrows) {
      // The same stage, one throw at a time and no clock.
      return {
        props: 3,
        maxHeight: DEMO_MAX_HEIGHT,
        required: { throws: FIRST_THROWS[sub].throws, loop: false },
        beatSeconds: 1,
      }
    }
    if (timing) {
      // A few 3s on a slow beat, the clock for the first time.
      return {
        props: 3,
        maxHeight: DEMO_THROW,
        required: { throws: Array<number>(TIMING_THROWS).fill(DEMO_THROW), loop: false },
        beatSeconds: 1.2,
      }
    }
    if (mode === 'levels') {
      return {
        props: level.props,
        maxHeight: level.maxHeight,
        required: { throws: parseVanillaThrows(levelPattern)!, loop: false },
        beatSeconds: level.beatSeconds,
      }
    }
    if (mode === 'freestyle') {
      const maxHeight = Math.min(freestyleProps + 6, GRAPH_MAX_HEIGHT)
      return { props: freestyleProps, maxHeight, required: null, beatSeconds }
    }
    if (!patternValid || patternTooHigh || patternThrows === null) return null
    return {
      props: ballCount(patternThrows),
      maxHeight: Math.max(...patternThrows),
      required: { throws: patternThrows, loop },
      beatSeconds,
    }
  }, [
    demo,
    firstThrows,
    sub,
    timing,
    mode,
    level,
    levelPattern,
    freestyleProps,
    beatSeconds,
    patternValid,
    patternTooHigh,
    patternThrows,
    loop,
  ])

  // The state graph of the setup's props and height, from the Go library.
  const graphQuery = useQuery({
    ...siteswapQueries.graph(setup?.props ?? 1, setup?.maxHeight ?? 1, 1),
    enabled: setup !== null,
  })
  const graph = useMemo(
    () =>
      setup && graphQuery.data ? indexGraph(graphQuery.data, setup.props, setup.maxHeight) : null,
    [setup, graphQuery.data],
  )

  const auto = (mode === 'pattern' && watch) || demo
  // Hardcore sets its own help, fading as the run goes on; the player's choice is for the rest.
  const hardcoreRun = mode === 'levels' && hardcore
  const assist: Assist = hardcoreRun
    ? hardcoreAssist(level)
    : (assistChoice ?? (timing ? 1 : mode === 'levels' ? levelAssist(level) : 0))

  const restart = useCallback(() => {
    if (mode === 'levels' && hardcore && hardcoreFailed) {
      setHardcoreFailed(false)
      const next = loseLife(lives)
      setLives(next.lives)
      // With lives left the level is tried again, with its own pattern;
      // with none, the run starts again from level 1.
      if (next.runOver) {
        setLevelIndex(0)
        setLevelPattern(generateLevelPattern(LEVELS[0]))
      }
    } else if (mode === 'levels' && levelDone) {
      // A cleared level comes with a fresh pattern; a failed one keeps its own, to be learned.
      setLevelPattern(generateLevelPattern(level))
      setLevelDone(false)
    }
    setAttempt((a) => a + 1)
  }, [mode, level, hardcore, hardcoreFailed, lives, levelDone])

  const handleComplete = () => {
    setUnlocked(unlockAfter(level.number, LEVELS.length))
    if (recordCleared(level.number, LEVELS.length)) setCleared(level.number)
    pushRecords()
    setConfetti((n) => n + 1)
    setLevelDone(true)
    if (hardcore) setLives(clearLevel(lives))
    if (level.number === LEVELS.length) setAchievement({ kind: 'finished', hardcore })
  }

  const handleOver = () => {
    if (!hardcore) return
    setHardcoreFailed(true)
    // The last life: the run ends here, with the levels it cleared.
    if (lives.left > 1) return
    if (levelIndex > 0 && recordHardcore(levelIndex, LEVELS.length)) {
      setHardcoreBest(levelIndex)
      pushRecords()
      setAchievement({ kind: 'hardcore-record', levels: levelIndex })
    }
  }

  const changeHardcore = (on: boolean) => {
    setHardcore(on)
    setHardcoreFailed(false)
    setLives(startLives())
    if (on) selectLevel(0)
  }

  const selectLevel = (index: number) => {
    if (guided) finishTutorial()
    setLevelDone(false)
    setLevelIndex(index)
    setLevelPattern(generateLevelPattern(LEVELS[index]))
    setAssistChoice(null)
  }

  const lessonTitle = demo
    ? t('game.tutorial.demoTitle')
    : paced
      ? t('game.tutorial.tryTitle', { done: sub + 1, total: FIRST_THROWS.length })
      : t('game.tutorial.timingTitle')
  const [first, second] = paced ? FIRST_THROWS[sub].throws : []
  const lessonText = demo
    ? t(touch ? 'game.tutorial.demoTouch' : 'game.tutorial.demoKeys', {
        throw: throwToChar(DEMO_THROW),
      })
    : paced
      ? FIRST_THROWS[sub].throws.includes(0)
        ? t('game.tutorial.hole')
        : paced.count === 2
          ? t('game.tutorial.twoInARow', { first, second })
          : `${t(touch ? 'game.tutorial.throwSwipe' : 'game.tutorial.throwKey', { target: first })} ${t('game.tutorial.noClock')}`
      : t('game.tutorial.timing', { count: TIMING_THROWS, throw: throwToChar(DEMO_THROW) })

  const changeMode = (next: Mode) => {
    navigate({ pathname: `/apps/game/${next}`, search: window.location.search })
    setAssistChoice(null)
  }

  return (
    <Stack>
      <Confetti burst={confetti} />
      <GameCongratulations achievement={achievement} onClose={() => setAchievement(null)} />
      <Stack gap={4}>
        <Text size="sm">
          <Trans
            i18nKey="game.tryJugglingSiteswaps"
            components={{ siteswaps: <Term id="siteswap" /> }}
          />
        </Text>
        <Text size="sm" c="dimmed">
          {t(INTRO_KEYS[mode])}{' '}
          {mode === 'levels' && !guided && (
            <Anchor component="button" type="button" size="sm" onClick={() => setLesson(0)}>
              {t('game.tutorial.howToPlay')}
            </Anchor>
          )}
        </Text>
      </Stack>
      <Group justify="space-between">
        <SegmentedControl
          value={mode}
          onChange={(value) => changeMode(value as Mode)}
          data={MODE_OPTIONS}
        />
        <Group gap="xs" wrap="nowrap">
          <Button
            hiddenFrom="sm"
            leftSection={<FullscreenIcon />}
            onClick={() => setImmersive(true)}
            disabled={!setup || guided}
          >
            {t('common.play')}
          </Button>
          <ShortcutHint shortcut={RESTART_KEYS} label={t('game.restart')}>
            <ActionIcon
              hiddenFrom="sm"
              variant="default"
              size="lg"
              onClick={restart}
              aria-label={t('game.restart')}
            >
              <ResetIcon />
            </ActionIcon>
          </ShortcutHint>
          <ShortcutHint shortcut={RESTART_KEYS}>
            <Button
              visibleFrom="sm"
              variant="default"
              leftSection={<ResetIcon />}
              onClick={restart}
            >
              {t('game.restart')}
            </Button>
          </ShortcutHint>
        </Group>
      </Group>

      {mode === 'levels' && (
        <Stack gap="xs">
          {hardcore ? (
            <Group gap="xs" wrap="nowrap" align="flex-start">
              <LivesLeft left={lives.left - (hardcoreFailed ? 1 : 0)} />
              <Text size="sm">
                {t('game.hardcoreLevelNumber', {
                  number: level.number,
                  length: LEVELS.length,
                  MAX_LIVES,
                })}
              </Text>
            </Group>
          ) : (
            <SimpleGrid cols={{ base: 3, sm: 9 }} spacing="xs">
              {LEVELS.map((l, i) => {
                const locked = l.number > Math.max(unlocked, clearedShown + 1)
                return (
                  <Tooltip
                    key={l.number}
                    multiline
                    w={220}
                    label={
                      locked
                        ? t('game.clearLevelNumber', { number: l.number - 1 })
                        : describeLevel(l)
                    }
                  >
                    {/* A disabled button shows no tooltip of its own, so the wrapper carries it. */}
                    <div>
                      <Button
                        fullWidth
                        variant={i === levelIndex ? 'filled' : 'default'}
                        disabled={locked}
                        leftSection={locked ? <PrivateIcon /> : undefined}
                        onClick={() => selectLevel(i)}
                        aria-label={t('game.levelNumberName', { number: l.number, name: l.name })}
                      >
                        {l.number}
                      </Button>
                    </div>
                  </Tooltip>
                )
              })}
            </SimpleGrid>
          )}
          <Group justify="space-between" gap="xs">
            <Group gap="xs">
              <StatusMark icon={MilestoneIcon} tooltip={t('game.highestLevelCleared')}>
                {clearedShown > 0
                  ? t('game.bestLevelClearedShown', {
                      clearedShown,
                    })
                  : t('game.noLevelCleared')}
              </StatusMark>
              {hardcoreShown > 0 && (
                <StatusMark
                  icon={StreakIcon}
                  color={dangerColor}
                  tooltip={t('game.levelsClearedRow')}
                >
                  {t('game.hardcoreBestHardcoreShown', {
                    hardcoreShown,
                  })}
                </StatusMark>
              )}
            </Group>
            {/* Hardcore is for those who have cleared the levels once. */}
            {(hardcore || clearedShown >= LEVELS.length) && (
              <Tooltip label={t('game.hardcore3Lives')} multiline w={260}>
                <Switch
                  size="xs"
                  label={t('game.hardcore')}
                  checked={hardcore}
                  onChange={(e) => changeHardcore(e.currentTarget.checked)}
                />
              </Tooltip>
            )}
          </Group>
        </Stack>
      )}
      {mode === 'freestyle' && (
        <PropsBallPicker
          mode="picker"
          value={freestyleProps}
          onChange={setFreestyleProps}
          max={7}
        />
      )}
      {mode === 'pattern' && (
        <Group align="flex-end" wrap="nowrap">
          <Box style={{ flex: 1 }}>
            <SiteswapPatternInput
              appId="game"
              value={patternText}
              onChange={setPatternText}
              constraints={gameConstraints}
            />
          </Box>
          <Tooltip label={t('game.loopEverPattern')}>
            <Box mb={6}>
              <Checkbox
                checked={loop}
                onChange={(e) => setLoop(e.currentTarget.checked)}
                label={<InfinityIcon size={20} aria-hidden />}
                aria-label={t('game.loopEver')}
              />
            </Box>
          </Tooltip>
        </Group>
      )}
      {mode === 'pattern' && (
        <Tooltip label={t('game.patternPlaysItself')} multiline w={240}>
          <Switch
            checked={watch}
            onChange={(e) => setWatch(e.currentTarget.checked)}
            label={t('game.autoplay')}
            w="fit-content"
          />
        </Tooltip>
      )}
      {mode !== 'levels' && (
        <Stack gap={4}>
          <Text size="sm">
            {t('game.secondsPerThrowBeatSeconds', {
              beatSeconds: beatSeconds.toFixed(2),
            })}
          </Text>
          <Slider
            min={0.1}
            max={1.2}
            step={0.05}
            value={beatSeconds}
            onChange={setBeatSeconds}
            label={null}
            thumbLabel={t('game.secondsPerThrow')}
          />
        </Stack>
      )}

      <Group justify="space-between">
        {auto ? (
          <span />
        ) : (
          <SegmentedControl
            size="xs"
            value={String(assist)}
            onChange={(value) => setAssistChoice(Number(value) as Assist)}
            data={HINT_OPTIONS}
            disabled={hardcoreRun}
            aria-label={t('game.hints')}
          />
        )}
        <Group gap="sm">
          <Tooltip label={metronome ? t('game.muteMetronome') : t('common.metronome')}>
            <ActionIcon
              variant={metronome ? 'filled' : 'default'}
              onClick={() => {
                resumeAudio()
                setMetronome(!metronome)
              }}
              aria-label={t('common.metronome')}
              aria-pressed={metronome}
            >
              <MetronomeIcon size={18} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label={t('game.showWhereState')}>
            <ActionIcon
              variant={advanced ? 'filled' : 'default'}
              onClick={() => setAdvanced(!advanced)}
              aria-label={t('common.stateGraph')}
              aria-pressed={advanced}
            >
              <StateGraphIcon size={18} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </Group>

      {guided && (
        <Alert color={accentColor} icon={<NoticeIcon />} title={lessonTitle}>
          <Stack gap="xs">
            <Text size="sm">{lessonText}</Text>
            <Group justify="space-between">
              {demo ? (
                <Button onClick={() => goToLesson(1)}>{t('game.tutorial.nextLesson')}</Button>
              ) : (
                <span />
              )}
              <Anchor component="button" type="button" size="sm" onClick={finishTutorial}>
                {t('game.tutorial.skip')}
              </Anchor>
            </Group>
          </Stack>
        </Alert>
      )}
      {mode === 'pattern' && !setup ? (
        <Alert color={dangerColor}>
          {patternTooHigh ? t('game.goesThrows') : t('game.enterValidVanilla')}
        </Alert>
      ) : !graph || !setup ? (
        <Group justify="center" p="xl">
          <Loader />
        </Group>
      ) : (
        <GameRun
          key={`${mode}|${levelIndex}|${freestyleProps}|${beatSeconds}|${debouncedPattern}|${loop}|${attempt}|${auto}|${immersive}|${lesson}|${sub}`}
          mode={mode}
          level={level}
          graph={graph}
          setup={setup}
          assist={assist}
          auto={auto}
          demo={demo}
          lesson={guided}
          paced={paced?.count}
          onPacedDone={() => (sub + 1 < FIRST_THROWS.length ? setSub(sub + 1) : goToLesson(2))}
          immersive={immersive}
          metronome={metronome}
          advanced={advanced}
          hardcore={hardcore}
          lives={lives.left}
          onComplete={guided ? () => {} : handleComplete}
          onOver={handleOver}
          onFullscreen={() => setImmersive(true)}
          onNextLevel={() => (guided ? goToLesson(lesson + 1) : selectLevel(levelIndex + 1))}
          onRestart={restart}
          onExit={() => setImmersive(false)}
        />
      )}
    </Stack>
  )
}

interface GameRunProps {
  mode: Mode
  level: GameLevel
  graph: WalkGraph
  setup: Setup
  assist: Assist
  /** The game plays the required pattern itself; no input is taken. */
  auto: boolean
  /** The first-visit demo: cues over the stage for what the player would do. */
  demo: boolean
  /** One of the lessons before level 1: no level text, and Next goes on to the next lesson. */
  lesson: boolean
  /** A lesson's throws one at a time with no clock: how many are asked for. */
  paced?: number
  /** The throws of a paced run are made. */
  onPacedDone: () => void
  /** Fill the screen (phones): a small reel above, the stage to swipe on, the keys below. */
  immersive: boolean
  metronome: boolean
  advanced: boolean
  /** Hardcore: a failed level costs a life, and the last one starts the whole run again. */
  hardcore: boolean
  /** Hardcore: the lives left as this attempt began. */
  lives: number
  onComplete: () => void
  /** The run ended in a game over. */
  onOver: () => void
  /** A tap on the stage on a phone: take the run full screen. */
  onFullscreen: () => void
  onNextLevel: () => void
  onRestart: () => void
  onExit: () => void
}

/** One play of a level, freestyle or pattern; remounted for each new one. */
function GameRun({
  mode,
  level,
  graph,
  setup,
  assist,
  auto,
  demo,
  lesson,
  paced,
  onPacedDone,
  immersive,
  metronome,
  advanced,
  hardcore,
  lives,
  onComplete,
  onOver,
  onFullscreen,
  onNextLevel,
  onRestart,
  onExit,
}: GameRunProps) {
  const { t } = useTranslation()
  const [state, setState] = useState<GameState>(() => createGame(graph, setup.required)!)
  const [beat, setBeat] = useState(0)
  const [paused, setPaused] = useState(false)
  // Whether the last throw was a swipe, so a wrong one can show the swipe it should have been.
  const [swiped, setSwiped] = useState(false)
  const [touch] = useState(hasTouch)
  const isMobile = useIsMobile()
  const [startState] = useState(state.state)
  const run = useRef<Run | null>(null)
  const stage = useRef<HTMLDivElement>(null)
  const swipeFrom = useRef<{ x: number; y: number; hand: 0 | 1 } | null>(null)

  // What the clock callbacks read, kept current without restarting the clock.
  const live = useRef({ metronome, onComplete, onOver, togglePause: () => {}, pauseNow: () => {} })
  const togglePause = () => {
    const current = run.current
    if (!current || current.state.status !== 'playing') return
    // Resuming, the clock picks up from the beat it stopped at.
    if (paused) current.startedAt = performance.now() - beat * current.beatMs
    setPaused(!paused)
  }
  // Leaving the tab or window stops the clock rather than costing the run.
  const pauseNow = () => {
    if (run.current?.state.status === 'playing' && !paused) setPaused(true)
  }
  useEffect(() => {
    live.current = { metronome, onComplete, onOver, togglePause, pauseNow }
  })
  useEffect(() => {
    const away = () => live.current.pauseNow()
    const onVisibility = () => document.hidden && away()
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('blur', away)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('blur', away)
    }
  }, [])

  const valid = useMemo(() => validHeights(graph, state.state), [graph, state.state])
  const keys = useMemo(
    // No 0 key: with no ball to throw, doing nothing is the 0.
    () => Array.from({ length: graph.maxHeight }, (_, i) => throwToChar(i + 1)),
    [graph.maxHeight],
  )

  /** Plays the throws that have fallen due, ticking the metronome for each. */
  const advance = (from: GameState, upTo: (g: GameState) => boolean, pending: Run['pending']) => {
    let next = from
    while (next.status === 'playing' && upTo(next)) {
      const key = auto
        ? throwToChar(requiredAt(next.required, next.beat) ?? 0)
        : pending?.index === next.beat
          ? pending.key
          : null
      const stepped = step(graph, next, key)
      if (live.current.metronome && stepped.beat > next.beat) {
        tick(throwHeight(stepped.history.at(-1)!) ?? 0)
      }
      next = stepped
    }
    return next
  }

  // The clock: each frame plays the beats that have fallen due.
  const playing = state.status === 'playing' && !paced
  useEffect(() => {
    if (!playing || paused) return
    let frame = 0
    const frameTick = () => {
      const current = run.current
      if (!current) return
      const now = (performance.now() - current.startedAt) / current.beatMs
      const next = advance(current.state, (g) => now >= g.beat, current.pending)
      if (next !== current.state) {
        current.state = next
        setState(next)
        if (next.status === 'complete' && mode === 'levels') live.current.onComplete()
      }
      setBeat(next.status === 'playing' ? now : next.beat)
      if (next.status === 'playing') frame = requestAnimationFrame(frameTick)
    }
    frame = requestAnimationFrame(frameTick)
    return () => cancelAnimationFrame(frame)
    // `advance` only reads refs and the graph, which are fixed for a run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, paused, mode])

  // A paced run: the game waits for each throw, then plays that beat out.
  const [pacedHint, setPacedHint] = useState<string>()
  const [animating, setAnimating] = useState(false)
  const pacedDone = paced !== undefined && state.beat >= paced
  const pacedDue = paced !== undefined ? requiredAt(state.required, state.beat) : undefined
  const playOut = (key: string | null) => {
    const next = step(graph, state, key)
    const from = state.beat
    const started = performance.now()
    const beatMs = 800
    setAnimating(true)
    setState(next)
    let frame = 0
    const run = () => {
      const progress = Math.min((performance.now() - started) / beatMs, 1)
      setBeat(from + progress * (next.beat - from))
      if (progress < 1) frame = requestAnimationFrame(run)
      else setAnimating(false)
    }
    frame = requestAnimationFrame(run)
    return () => cancelAnimationFrame(frame)
  }
  const pacedPress = (key: string) => {
    if (animating || pacedDone || pacedDue === undefined || pacedDue === 0) return
    const height = throwHeight(key)
    if (height === null) return
    if (height !== pacedDue) {
      setPacedHint(t('game.tutorial.wrongThrow', { got: throwToChar(height), target: pacedDue }))
      return
    }
    setPacedHint(undefined)
    playOut(key)
  }
  // A 0 is a hole: nothing to throw, so the beat passes by itself.
  useEffect(() => {
    if (paced === undefined || animating || pacedDone || pacedDue !== 0) return
    const id = setTimeout(() => playOut(null), 1500)
    return () => clearTimeout(id)
    // `playOut` reads the state it is made for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paced, animating, pacedDone, pacedDue, state.beat])
  // The throws asked for are made: on to the next.
  useEffect(() => {
    if (!pacedDone || animating) return
    const id = setTimeout(onPacedDone, 900)
    return () => clearTimeout(id)
    // `onPacedDone` is a new function on every render of the panel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pacedDone, animating])

  const press = useCallback(
    (key: string, at: number) => {
      const height = throwHeight(key)
      if (height === null || height > graph.maxHeight) return
      if (assist === 3 && !valid.includes(height)) return
      const current = run.current
      if (!current) {
        // The first key starts the run and is its first throw.
        resumeAudio()
        const started = step(graph, state, key)
        if (live.current.metronome && started.beat > 0) tick(height)
        run.current = {
          state: started,
          startedAt: at,
          beatMs: setup.beatSeconds * 1000,
          pending: null,
        }
        setState(started)
        return
      }
      if (current.state.status !== 'playing') return
      const sinceStart = (at - current.startedAt) / current.beatMs
      const index = Math.floor(sinceStart) + 1
      if (sinceStart - Math.floor(sinceStart) < 1 - INPUT_WINDOW) {
        // The window of this beat has not opened: too early is an error like too late.
        const ended = endEarly(current.state, key)
        current.state = ended
        setState(ended)
        return
      }
      // The first key of a window is the throw; later ones are ignored.
      if (current.pending?.index !== index) current.pending = { index, key }
    },
    [graph, state, assist, valid, setup.beatSeconds],
  )
  /** A throw keyed or swiped in: on the beat, or in a paced run when the game is waiting for it. */
  const throwKey = (key: string, at: number) =>
    paced !== undefined ? pacedPress(key) : press(key, at)
  const throwKeyRef = useRef(throwKey)
  useEffect(() => {
    throwKeyRef.current = throwKey
  })

  // Playing itself, the run starts as soon as it is shown, with the pattern's first throw.
  useEffect(() => {
    if (!auto || run.current) return
    const first = requiredAt(state.required, 0)
    if (first !== undefined) press(throwToChar(first), performance.now())
    // Once, when the run mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : null
      if (paused && !event.ctrlKey && !event.metaKey && !event.altKey && event.key !== 'Escape') {
        // Any key goes on from a pause; it is not a throw.
        if (event.key !== 'Enter' || !target?.closest('button, a')) {
          event.preventDefault()
          live.current.togglePause()
        }
        return
      }
      if (auto) {
        if (event.key === 'Escape' || (event.key === 'Enter' && !target?.closest('button, a'))) {
          onRestart()
        }
        if (event.key === ' ' && !target?.closest('button, a, input')) {
          event.preventDefault()
          live.current.togglePause()
        }
        return
      }
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return
      if (target && isTextEntry(target)) return
      if (event.key === 'Escape' || (event.key === 'Enter' && !target?.closest('button, a'))) {
        return onRestart()
      }
      if (event.key.length === 1 && throwHeight(event.key) !== null) {
        event.preventDefault()
        setSwiped(false)
        throwKeyRef.current(event.key, event.timeStamp)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [press, onRestart, auto, paused])

  // Swipes: the hand that throws on the beat a swipe is made for.
  const handFor = (at: number): 0 | 1 => {
    if (paced !== undefined) return (state.beat % 2) as 0 | 1
    const current = run.current
    const index = current ? Math.floor((at - current.startedAt) / current.beatMs) + 1 : 0
    return (index % 2) as 0 | 1
  }
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    e.currentTarget.setPointerCapture(e.pointerId)
    swipeFrom.current = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      hand: handFor(e.timeStamp),
    }
  }
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const from = swipeFrom.current
    swipeFrom.current = null
    if (!from) return
    if (paused) {
      togglePause()
      return
    }
    // Pressing the stage of a finished run starts again, unless it is the very touch that ended it.
    if (state.status === 'over' || state.status === 'complete') {
      if (performance.now() - endedAtTime.current > 500) onRestart()
      return
    }
    const rect = e.currentTarget.getBoundingClientRect()
    const wrongSide = startsOnWrongSide({
      start: from,
      end: { x: e.clientX - rect.left, y: e.clientY - rect.top },
      width: rect.width,
      height: rect.height,
      maxHeight: graph.maxHeight,
      hand: from.hand,
    })
    if (wrongSide && paced !== undefined) {
      setPacedHint(t('game.tutorial.wrongSide'))
      return
    }
    const current = run.current
    if (wrongSide && current && current.state.status === 'playing' && !auto) {
      // A swipe from the hand that is not throwing is an error, like a wrong key.
      const ended = endWrongSide(current.state)
      current.state = ended
      setState(ended)
      return
    }
    const height = swipeHeight({
      start: from,
      end: { x: e.clientX - rect.left, y: e.clientY - rect.top },
      width: rect.width,
      height: rect.height,
      hand: from.hand,
      maxHeight: graph.maxHeight,
      // With only valid throws keyable, a swipe resolves to one of them.
      valid: assist === 3 ? valid : undefined,
      // The throw the reel shows as due: a swipe near it is taken for it.
      due:
        paced !== undefined
          ? pacedDue
          : current
            ? requiredAt(current.state.required, current.state.beat)
            : undefined,
    })
    if (isMobile && !immersive && !demo && (height === null || auto)) {
      // A tap rather than a swipe: go full screen, where the stage is big enough to swipe on.
      const moved = Math.hypot(e.clientX - rect.left - from.x, e.clientY - rect.top - from.y)
      if (moved < 12) return onFullscreen()
    }
    if (height !== null && !auto) {
      setSwiped(true)
      throwKey(throwToChar(height), e.timeStamp)
    }
  }

  const reelTokens = useMemo(
    () =>
      reelTokensFor(
        paced !== undefined && state.required
          ? { ...state.required, throws: state.required.throws.slice(0, paced) }
          : state.required,
        state.history,
      ),
    [state.required, state.history, paced],
  )
  // The graph only grows as you play, so the drawing does not jump around:
  // the states within a throw of the pattern's own and of every state visited.
  const [shown, setShown] = useState<Set<string>>(
    () => new Set(nearStates(graph.data, startStates(graph, state))),
  )
  const unseen = nearStates(graph.data, [state.state]).filter((id) => !shown.has(id))
  if (unseen.length > 0) setShown(new Set([...shown, ...unseen]))
  const nearby = useMemo(
    (): StateGraphData | null =>
      advanced
        ? {
            nodes: graph.data.nodes.filter((n) => shown.has(n.id)),
            edges: graph.data.edges.filter((e) => shown.has(e.source) && shown.has(e.target)),
          }
        : null,
    [advanced, graph.data, shown],
  )
  const over = state.status === 'over'
  const endedAtTime = useRef(0)
  useEffect(() => {
    if (!over) return
    endedAtTime.current = performance.now()
    if (mode === 'levels') live.current.onOver()
  }, [over, mode])
  // A run that has ended plays on a little: balls still in the air are caught, a dropped one falls.
  const endedAt = state.status === 'over' || state.status === 'complete' ? state.beat : null
  useEffect(() => {
    if (endedAt === null) return
    const beatMs = setup.beatSeconds * 1000
    const last = Math.min(Math.max(endedAt, ...state.flights.map((f) => f.landBeat)), endedAt + 8)
    const started = performance.now()
    let frame = 0
    const settle = () => {
      const now = Math.min(endedAt + (performance.now() - started) / beatMs, last)
      setBeat(now)
      if (now < last) frame = requestAnimationFrame(settle)
    }
    frame = requestAnimationFrame(settle)
    return () => cancelAnimationFrame(frame)
    // The flights are fixed once the run is over.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endedAt, setup.beatSeconds])
  // The path walked so far in the graph, and the throw just made.
  const walk = useMemo(() => {
    const states = new Set([startState])
    const edges = new Set<string>()
    let at = startState
    let last: string[] = []
    for (const c of state.history) {
      const edge = graph.edges.get(`${at}:${throwHeight(c)}`)
      if (!edge) break
      edges.add(edge.id)
      states.add(edge.target)
      at = edge.target
      last = [edge.id]
    }
    return { visited: { states: [...states], edges: [...edges] }, last }
  }, [graph, startState, state.history])
  const windowProgress = playing ? Math.min((beat - (state.beat - 1)) * 100, 100) : 0

  const announcement =
    state.status === 'over' && state.reason
      ? t('game.val', { val: GAME_OVER_TEXT[state.reason] })
      : state.status === 'complete'
        ? mode === 'levels'
          ? t('game.levelNumberComplete', {
              number: level.number,
            })
          : t('game.patternComplete')
        : paused
          ? 'Paused.'
          : ''
  // Read out by screen readers, for whom the stage and its banners are only a picture.
  const announcer = (
    <VisuallyHidden role="status" aria-live="polite">
      {announcement}
    </VisuallyHidden>
  )
  const showReel = mode !== 'freestyle'
  const reel = (
    <SiteswapReel
      tokens={reelTokens}
      currentIndex={state.beat}
      rowsAbove={immersive ? 2 : 4}
      rowsBelow={immersive ? 0 : 2}
      rowHeight={immersive ? 34 : 44}
      slideMs={Math.min(140, setup.beatSeconds * 400)}
    />
  )
  // The easiest hints light up only the key asked for, where one is.
  const due = requiredAt(state.required, state.beat)
  const stageView = (
    <div
      ref={stage}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => (swipeFrom.current = null)}
      style={{
        touchAction: 'none',
        position: 'relative',
        ...(immersive ? { flex: 1, minHeight: 0 } : {}),
      }}
    >
      <SiteswapGameStage
        state={state}
        beat={beat}
        activeHand={(state.beat % 2) as 0 | 1}
        minHeight={mode === 'freestyle' ? setup.props + 2 : 5}
        fill={immersive}
      />
      {paused && (
        <StageBanner>{touch ? t('game.pausedTapStage') : t('game.pausedPressKey')}</StageBanner>
      )}
      {demo && (
        <DemoCue
          beat={beat}
          stateBeat={state.beat}
          touch={touch}
          due={requiredAt(state.required, state.beat)}
        />
      )}
      {paced !== undefined && touch && !pacedDone && !animating && (
        <SwipeZones activeHand={state.beat % 2} />
      )}
      {paced !== undefined && pacedDue === 0 && !pacedDone && <HoleCue />}
      {paced !== undefined && pacedDone && (
        <StageBanner tone="done">{t('game.tutorial.niceOne')}</StageBanner>
      )}
      {paced === undefined && state.status === 'ready' && !auto && touch && (
        <SwipeZones activeHand={state.beat % 2} />
      )}
      {paced === undefined && state.status === 'ready' && !auto && !touch && (
        <StageBanner>{t('game.pressKeyStart')}</StageBanner>
      )}
      {state.status === 'over' && state.reason && (
        <StageBanner tone="over">
          {GAME_OVER_TEXT[state.reason]}.{' '}
          {hardcore && mode === 'levels'
            ? lives > 1
              ? `${t('game.countLivesLeft', { count: lives - 1 })} `
              : `${t('game.noLivesLeft')} `
            : ''}
          {touch ? t('game.tapStageTry') : t('game.pressEnterClick')}
        </StageBanner>
      )}
      {state.status === 'complete' && paced === undefined && (
        <StageBanner tone="done">
          {lesson
            ? t('game.tutorial.lessonDone')
            : mode === 'levels'
              ? level.number < LEVELS.length
                ? t('game.levelNumberCompleteNext', { number: level.number })
                : t('game.finishedGame')
              : t('game.playedWholePattern')}{' '}
          {touch ? t('game.tapStagePlay') : t('game.pressEnterClickPlay')}
        </StageBanner>
      )}
      {touch && !auto && (state.status === 'ready' || state.status === 'playing') && (
        <SwipeScale maxHeight={graph.maxHeight} />
      )}
      {(state.status === 'ready' || state.status === 'playing') && !pacedDone && (
        <DueThrow height={requiredAt(state.required, state.beat)} />
      )}
      {/* Full screen, the hearts sit in the stage's empty top corner: the bar above is full. */}
      {immersive && mode === 'levels' && hardcore && (
        <Box pos="absolute" top={8} left={8} style={{ pointerEvents: 'none' }}>
          <LivesLeft left={lives - (state.status === 'over' ? 1 : 0)} />
        </Box>
      )}
      {assist === 3 &&
        touch &&
        !auto &&
        (state.status === 'ready' || state.status === 'playing') && (
          <SwipeTargets
            heights={due !== undefined && due > 0 ? [due] : valid.filter((h) => h > 0)}
            maxHeight={graph.maxHeight}
          />
        )}
      {state.status === 'over' && state.reason === 'wrong-side' && (
        <SwipeZones activeHand={state.beat % 2} labelled={false} />
      )}
      {state.status === 'over' && state.reason === 'wrong-throw' && swiped && (
        <ExpectedSwipe
          height={requiredAt(state.required, state.beat) ?? 0}
          detected={state.attempt}
          maxHeight={graph.maxHeight}
          hand={(state.beat % 2) as 0 | 1}
        />
      )}
    </div>
  )
  const diagram = !immersive ? failureDiagram(state) : null
  const messages = (
    <>
      {pacedHint && (
        <Text c={dangerColor} ta="center" role="alert">
          {pacedHint}
        </Text>
      )}
      {state.status === 'ready' && paced === undefined && (
        <Stack gap={2}>
          <Text ta="center" c="dimmed" size={immersive ? 'sm' : undefined}>
            {mode === 'levels' &&
              !lesson &&
              t('game.levelNumberNameProps', {
                number: level.number,
                name: level.name,
                props: level.props,
                beatSeconds: level.beatSeconds,
              })}
            {mode !== 'levels' && t('game.propsBalls', { props: setup.props })}
            {auto
              ? t('game.playingPattern')
              : touch
                ? t('game.swipeHighlightedSide')
                : t('game.keys1F')}
          </Text>
          {!touch && !auto && (
            <Text ta="center" c="dimmed" size="sm">
              {t('game.playingPhoneFun')}
            </Text>
          )}
        </Stack>
      )}
      {diagram && (
        // The stage already says it is over; this adds the picture of what went wrong.
        <Alert color={dangerColor} title={t('game.whatWentWrong')}>
          <SiteswapDiagram
            model={draftLadder(diagram.throws)}
            hands={1}
            firstBeat={diagram.firstBeat}
            colorBy="height"
            problems={diagram.problems}
          />
        </Alert>
      )}
    </>
  )
  const autoControls = auto && (
    <Group justify="center">
      <ShortcutHint shortcut="Space">
        <Button
          variant="default"
          leftSection={paused ? <PlayIcon /> : <PauseIcon />}
          onClick={togglePause}
          disabled={state.status !== 'playing'}
        >
          {paused ? t('common.resume') : t('common.pause')}
        </Button>
      </ShortcutHint>
    </Group>
  )
  const keypad = !auto && (
    <Group justify="center" gap="xs">
      {keys.map((key) => {
        const height = throwHeight(key)!
        const isValid = valid.includes(height)
        return (
          // the key is the button's own text, so it only announces it
          <ShortcutHint key={key} shortcut={key}>
            <Button
              variant={
                assist >= 2 && isValid && (assist < 3 || due === undefined || height === due)
                  ? 'filled'
                  : 'default'
              }
              disabled={assist === 3 && !isValid}
              size={immersive ? 'compact-xl' : 'compact-lg'}
              onPointerDown={(e) => {
                setSwiped(false)
                throwKey(key, e.timeStamp)
              }}
              tabIndex={-1}
            >
              {key}
            </Button>
          </ShortcutHint>
        )
      })}
    </Group>
  )
  const nextLevel = state.status === 'complete' &&
    paced === undefined &&
    mode === 'levels' &&
    (lesson || level.number < LEVELS.length) && (
      <Group justify="center">
        {demo && (
          <Button variant="default" onClick={onRestart}>
            {t('game.tutorial.watchAgain')}
          </Button>
        )}
        <Button onClick={onNextLevel}>
          {lesson ? t('game.tutorial.continue') : t('game.nextLevel')}
        </Button>
      </Group>
    )

  if (immersive) {
    return (
      <Box
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 300,
          display: 'flex',
          flexDirection: 'column',
          gap: 'var(--mantine-spacing-xs)',
          padding: 'var(--mantine-spacing-xs)',
          background: 'var(--mantine-color-body)',
        }}
      >
        <Group justify="space-between" wrap="nowrap">
          <Group gap="xs" wrap="nowrap">
            <ActionIcon
              variant="default"
              size="lg"
              onClick={onExit}
              aria-label={t('game.leaveFullScreen')}
            >
              <ExitFullscreenIcon />
            </ActionIcon>
            {mode === 'levels' && (
              <Text fw={700} c={hardcore ? dangerColor : undefined}>
                {/* In hardcore the red level and the hearts on the stage say so. */}
                {t('game.levelNumberLength', {
                  number: level.number,
                  length: LEVELS.length,
                })}
              </Text>
            )}
          </Group>
          {showReel && (
            <Paper p={4} w={88}>
              {reel}
            </Paper>
          )}
          <ShortcutHint shortcut={RESTART_KEYS} label={t('game.restart')}>
            <ActionIcon
              variant="default"
              size="lg"
              onClick={onRestart}
              aria-label={t('game.restart')}
            >
              <ResetIcon />
            </ActionIcon>
          </ShortcutHint>
        </Group>
        {announcer}
        {stageView}
        {assist >= 1 && !auto && paced === undefined && <TimingWindow progress={windowProgress} />}
        {messages}
        {nextLevel}
        {autoControls || keypad}
      </Box>
    )
  }

  return (
    <Stack>
      {announcer}
      <Group wrap="nowrap" align="stretch" gap="sm">
        <Paper p="sm" style={{ flex: 1, minWidth: 0 }}>
          {stageView}
          {assist >= 1 && !auto && paced === undefined && (
            <TimingWindow progress={windowProgress} />
          )}
        </Paper>
        {showReel && (
          <Paper p="xs" w={96} style={{ flexShrink: 0, alignSelf: 'center' }}>
            {reel}
          </Paper>
        )}
      </Group>

      {/* The keys come right under the stage: what changes below them (messages, the diagram of a failure) must not move them. */}
      {autoControls || keypad}
      {messages}
      {nextLevel}

      {mode === 'freestyle' && <Discovered patterns={state.discovered} />}

      {nearby && (
        <Suspense
          fallback={
            <Group justify="center" p="md">
              <Loader />
            </Group>
          }
        >
          <SiteswapStateGraph
            data={nearby}
            readOnly
            hideStats
            highlightState={state.state}
            highlightEdges={walk.last}
            visited={walk.visited}
            exploreHref={`/apps/graph?props=${setup.props}&height=${setup.maxHeight}`}
          />
        </Suspense>
      )}

      <Text size="sm" c="dimmed">
        {lesson || auto ? null : t('game.keyThrowBefore')}
      </Text>
    </Stack>
  )
}

/**
 * A message over the stage, where the eye already is: how to start, why a run
 * ended (the stage turns red) or that it is done, and what key goes on.
 */
function StageBanner({ children, tone }: { children: ReactNode; tone?: 'over' | 'done' }) {
  const color = tone === 'over' ? dangerColor : tone === 'done' ? achievedColor : accentColor
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        // Above the swipe zones and marks drawn over the stage, which come after it.
        zIndex: 1,
        pointerEvents: 'none',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'flex-start',
        padding: 'var(--mantine-spacing-md)',
        borderRadius: 'var(--mantine-radius-md)',
        background:
          tone === 'over'
            ? `color-mix(in srgb, ${themeVar(dangerColor)} 18%, transparent)`
            : undefined,
      }}
    >
      <Text
        fw={600}
        ta="center"
        px="md"
        py="xs"
        style={{
          borderRadius: 'var(--mantine-radius-md)',
          background: 'var(--mantine-color-body)',
          border: `2px solid ${themeVar(color)}`,
          color: tone === 'over' ? themeVar(dangerColor, 'light-color') : undefined,
        }}
      >
        {children}
      </Text>
    </div>
  )
}

/**
 * The throw due now, large and faint in the middle of the stage, so a player watching
 * the stage or their fingers need not look up to the reel. Nothing in
 * Freestyle, where no throw is due.
 */
function DueThrow({ height }: { height: number | undefined }) {
  if (height === undefined) return null
  return (
    <Center
      aria-hidden
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
      fz={96}
      fw={800}
      c={themeVar(accentColor)}
      opacity={0.35}
    >
      {throwToChar(height)}
    </Center>
  )
}

/** The lives left in a hardcore run, as hearts: full for each one left. */
function LivesLeft({ left }: { left: number }) {
  const { t } = useTranslation()
  return (
    <Group
      gap={2}
      wrap="nowrap"
      role="img"
      aria-label={t('game.leftMAXLIVES', {
        left,
        MAX_LIVES,
      })}
      c={themeVar(dangerColor)}
    >
      {Array.from({ length: MAX_LIVES }, (_, i) => (
        <LifeIcon key={i} size={18} weight={i < left ? 'fill' : 'regular'} aria-hidden />
      ))}
    </Group>
  )
}

/**
 * The easiest hint mode's help on a touch screen: a mark at the end of every
 * swipe that is accepted now. An even throw ends above the throwing hand, an
 * odd one in the middle of the stage (or across it).
 */
function SwipeTargets({ heights, maxHeight }: { heights: number[]; maxHeight: number }) {
  const color = themeVar(accentColor)
  return (
    <svg
      aria-hidden
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
      }}
    >
      {heights.map((h) => {
        const x = 50
        const y = heightToY(h, maxHeight) * 100
        return (
          <g key={h}>
            <circle cx={`${x}%`} cy={`${y}%`} r={13} fill={color} opacity={0.25} />
            <circle cx={`${x}%`} cy={`${y}%`} r={13} fill="none" stroke={color} strokeWidth={2} />
            <text
              x={`${x}%`}
              y={`${y}%`}
              dy="0.35em"
              textAnchor="middle"
              fontWeight={700}
              fontSize={14}
              fill={color}
            >
              {throwToChar(h)}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

/**
 * The swipe a wrong throw should have been, drawn over the stage: from the
 * throwing hand's side, as long as the throw is high, ending on the other side
 * for an odd throw (which crosses).
 */
function ExpectedSwipe({
  height,
  detected,
  maxHeight,
  hand,
}: {
  height: number
  /** The throw the swipe was read as. */
  detected: number | null
  maxHeight: number
  hand: 0 | 1
}) {
  const { t } = useTranslation()
  const startX = hand === 0 ? 75 : 25
  const endX = height % 2 === 1 ? 100 - startX : startX
  const startY = HAND_LINE * 100
  const endY = Math.max(6, heightToY(height, maxHeight) * 100)
  const color = themeVar(accentColor)
  return (
    <svg
      aria-hidden
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
      }}
    >
      <defs>
        <marker
          id="expected-arrow"
          markerWidth="8"
          markerHeight="8"
          refX="4"
          refY="4"
          orient="auto"
        >
          <path d="M0,0 L8,4 L0,8 z" fill={color} />
        </marker>
      </defs>
      <line
        x1={`${startX}%`}
        y1={`${startY}%`}
        x2={`${endX}%`}
        y2={`${endY}%`}
        stroke={color}
        strokeWidth={4}
        strokeLinecap="round"
        strokeDasharray="8 6"
        markerEnd="url(#expected-arrow)"
      />
      <text
        x={`${endX}%`}
        y={`${Math.min(endY + 8, 96)}%`}
        dx={endX === startX ? 14 : 0}
        textAnchor={endX === startX ? 'start' : 'middle'}
        fontWeight={700}
        fontSize={16}
        fill={color}
      >
        {withColon(t('game.expected'))} {throwToChar(height)}
        {detected !== null && (
          <tspan x={`${endX}%`} dy={20} fill={themeVar(dangerColor)}>
            {withColon(t('game.detected'))} {throwToChar(detected)}
          </tspan>
        )}
      </text>
    </svg>
  )
}

/** The states within a throw of any of `ids`, and those states themselves. */
function nearStates(data: StateGraphData, ids: string[]): string[] {
  return [...new Set(ids.flatMap((id) => neighbourhood(data, id, 1).nodes.map((n) => n.id)))]
}

/** The states the graph starts with: those a required pattern passes through, or where play begins. */
function startStates(graph: WalkGraph, game: GameState): string[] {
  const walk = game.required
    ? walkPattern(game.required.throws.map(throwToChar).join(''), graph.data)
    : null
  return walk ? walk.stateIds : [game.state]
}

/** The time to the next throw: the whole window is the range a key counts in, ending on the beat. */
function TimingWindow({ progress }: { progress: number }) {
  const { t } = useTranslation()
  return (
    <Box
      role="progressbar"
      aria-label={t('game.timeNextThrow')}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress)}
      mt="xs"
      h={12}
      style={{
        position: 'relative',
        borderRadius: 6,
        background: themeVar(accentColor, 'light'),
        border: `1px solid ${themeVar(accentColor)}`,
      }}
    >
      {/* The part of the beat before a key counts: a key here comes too early. */}
      <Box
        h="100%"
        title={t('game.early')}
        style={{
          position: 'absolute',
          left: 0,
          width: `${(1 - INPUT_WINDOW) * 100}%`,
          borderRadius: '6px 0 0 6px',
          background: themeVar(neutralColor, 'light'),
          borderRight: `1px dashed ${themeVar(neutralColor)}`,
        }}
      />
      <Box
        h="100%"
        style={{
          position: 'relative',
          width: `${progress}%`,
          borderRadius: 6,
          background: themeVar(accentColor),
          opacity: 0.55,
        }}
      />
      <Box
        style={{
          position: 'absolute',
          right: -2,
          top: -4,
          bottom: -4,
          width: 4,
          borderRadius: 2,
          background: themeVar(accentColor),
        }}
      />
    </Box>
  )
}

/** The prime patterns a freestyle run has closed, each linked to its info page. */
function Discovered({ patterns }: { patterns: string[] }) {
  const { t } = useTranslation()
  return (
    <Stack gap="xs">
      <Group gap="xs">
        <Text fw={500}>{t('game.patternsFound')}</Text>
        <Badge>{patterns.length}</Badge>
      </Group>
      {patterns.length === 0 ? (
        <Text size="sm" c="dimmed">
          {t('game.comeBackState')}
        </Text>
      ) : (
        <Group gap="sm">
          {patterns.map((pattern) => (
            <SiteswapLink key={pattern} pattern={pattern} />
          ))}
        </Group>
      )}
    </Stack>
  )
}

/** Blank rows after the throws, so the reel's lookahead and look-back don't wrap round to the other end. */
const REEL_PADDING = 8

/**
 * The reel's tokens: a looping pattern as is (the reel wraps round, as the
 * pattern does); a level's throws, upcoming ones above the focus; or, in
 * freestyle, the throws made so far with the next to come blank.
 */
function reelTokensFor(required: Requirement | null, history: string): BeatToken[] {
  const token = (c: string): BeatToken => ({
    text: c,
    heights: [throwHeight(c) ?? 0],
    is_rest: false,
  })
  if (required?.loop) return required.throws.map((h) => token(throwToChar(h)))
  // After the last throw the reel goes on as a track of dots rather than blank rows.
  const blank: BeatToken = { text: '', heights: [], is_rest: true }
  const throws = required ? required.throws.map(throwToChar).join('') : history
  return [...[...throws].map(token), ...Array.from({ length: REEL_PADDING }, () => blank)]
}

/** Whether typing there is meant for the field: not a radio or checkbox, which a click leaves focused. */
function isTextEntry(target: HTMLElement): boolean {
  if (target instanceof HTMLInputElement) {
    return !['radio', 'checkbox', 'button', 'range'].includes(target.type)
  }
  return !!target.closest('textarea, select, [contenteditable]')
}
