// The app's colors, under names that say what they mean rather than what
// they look like, so one meaning always gets one color: dangerColor
// wherever something is deleted or went wrong, achievedColor wherever a
// goal is reached, ... Components take colors from here only (a lint
// rule rejects color literals elsewhere, and a test does the same for the
// CSS files); to color something new, add a semantic name below.
//
// Most are Mantine theme colors (a name, optionally with a shade), which
// Mantine resolves per color scheme. Canvas and three.js drawing can't
// read CSS variables, so their palettes are literal values.

import dangerMenuItemClasses from './dangerMenuItem.module.css'
import type { ScenePalette } from '@gojuggle/animator-three'
import {
  darken,
  DEFAULT_THEME,
  luminance,
  type CSSVariablesResolver,
  type MantineColor,
} from '@mantine/core'

/**
 * A Mantine color as a CSS variable, for style objects, SVG, and CSS:
 * themeVar('red.7') is var(--mantine-color-red-7). Without a shade it is
 * the color's filled variant (or the given one), which Mantine adapts to
 * dark mode: themeVar('teal') is var(--mantine-color-teal-filled).
 */
export function themeVar(
  color: MantineColor,
  variant: 'filled' | 'light' | 'light-color' = 'filled',
): string {
  const [name, shade] = color.split('.')
  return shade ? `var(--mantine-color-${name}-${shade})` : `var(--mantine-color-${name}-${variant})`
}

/**
 * A Mantine color as a literal hex value, for drawing that can't read CSS
 * variables (three.js): themeHex('blue.5') is Mantine's blue 5. Without a
 * shade it is the primary shade, 6. The app keeps Mantine's default colors.
 */
export function themeHex(color: MantineColor): string {
  const [name, shade = '6'] = color.split('.')
  return DEFAULT_THEME.colors[name][Number(shade)]
}

// Status
/** Deleting, destructive actions, and errors. */
export const dangerColor: MantineColor = 'red'
/**
 * The props of a destructive `Menu.Item`: the text and hover fill that stay
 * readable in both color schemes (`dangerMenuItem.module.css` says how), in
 * place of Mantine's own, which do not.
 */
export const dangerMenuItemProps = { className: dangerMenuItemClasses.item }
/** Something to look at before going on: a large graph, a stale session. */
export const warningColor: MantineColor = 'yellow'
/** Neutral, secondary things: private, cancel, unset. */
export const neutralColor: MantineColor = 'gray'
/** The count on the header's bell: how many notices are waiting. */
export const notificationColor: MantineColor = 'red'
/** Information: a notice that needs no action. */
export const infoColor: MantineColor = 'blue'
/** News the admins announced, in the header's notifications. */
export const announcementColor: MantineColor = 'grape'
/** A highlighted value or the selected item, in the app's accent. */
export const accentColor: MantineColor = 'blue'
/** A blog post only the dev server shows: a draft, or one published on a day to come. */
export const draftColor: MantineColor = 'orange'
/** The text shade of warningColor, readable on the page (see readableTextVariables). */
export const warningTextColor: MantineColor = 'yellow'

// Progress: goals, projects, the PLZ challenge
/** A goal achieved, a project or challenge done. */
export const achievedColor: MantineColor = 'teal'
/** Progress short of done, drawn on top of achievedColor's share. */
export const partialColor: MantineColor = 'teal.3'
/**
 * partialColor's counterpart in text, readable on the page: no shade of
 * teal light enough to stand apart from achievedColor's text reaches 4.5:1.
 */
export const partialTextColor: MantineColor = 'cyan'
/** A goal still open. */
export const openGoalColor: MantineColor = 'blue'

// Siteswaps
/** A valid pattern, a check that passed. */
export const validColor: MantineColor = 'green'
/** The text shade of validColor. */
export const validTextColor: MantineColor = 'green.7'
/** An invalid pattern or input that can't be read, the user's to fix. */
export const invalidColor: MantineColor = 'orange'
/** A yes in a table of properties (prime, excited, ...). */
export const yesColor: MantineColor = 'green'
/** A ground state pattern, which starts from the base pattern. */
export const groundStateColor: MantineColor = 'green'
/** An excited pattern, which needs throws to get in and out. */
export const excitedColor: MantineColor = 'orange'
/** A prime pattern (one that visits no state twice). */
export const primeColor: MantineColor = 'teal'
/** A composite pattern, the opposite of prime. */
export const compositeColor: MantineColor = 'grape'

// Tricks and lists
/** Heights a generated pattern must not use, and must use. */
export const excludedHeightColor: MantineColor = 'red.7'
export const requiredHeightColor: MantineColor = 'green.7'
/** The height filter's chips for those two: a pale fill and a soft border around the text color. */
export const heightChipColors = {
  excluded: { background: 'red.0', border: 'red.3' },
  required: { background: 'green.0', border: 'green.3' },
} as const satisfies Record<string, Record<string, MantineColor>>
/** The props picker: chosen, previewed (hovered), and not chosen. */
export const ballColors = {
  chosen: 'blue.6',
  preview: 'blue.4',
  off: 'gray.4',
} as const satisfies Record<string, MantineColor>
/** In the trick graph, a trick that is someone else's (yours are the primary color). */
export const sharedTrickColor: MantineColor = 'gray.5'
/** Shared with others: a public list, a shared project. */
export const sharedColor: MantineColor = 'teal'
/** How one trick relates to another. */
export const referenceColors = {
  prerequisite: 'blue',
  variation: 'orange',
  related: 'gray',
} as const satisfies Record<string, MantineColor>
/** The hands the video tracker draws over a saved video, which has no page text color to borrow. */
export const overlayHandInk = '#ffffff'
/** The pens of the replay's drawing tool: bright on most pictures, and apart from each other. */
export const paintColors = ['#fcc419', '#fa5252', '#51cf66', '#ffffff']
/** Recording, live: the audio counter, the animator's export. */
export const recordingColor: MantineColor = 'red'
/** Experimental, not finished: the dev mini apps. */
export const experimentalColor: MantineColor = 'yellow'
/** A fun fact about a siteswap: the Info page's trivia bullets. */
export const triviaColor: MantineColor = 'yellow.6'
/** A trick liked in the swipe view, saved to the user's library. */
export const likeColor: MantineColor = 'pink'
/** A mountain on the Mountain Siteswaps map. */
export const mountainColor: MantineColor = 'grape'
/** A practice streak, and the reminder to keep it. */
export const streakColor: MantineColor = 'orange'
/** A streak that is over. */
export const streakOffColor: MantineColor = 'gray.5'
/** A practice session that is paused. */
export const pausedColor: MantineColor = 'gray.5'

// Practice plans, bars, and spaced repetition
/** A plan: a practice session that has not started yet. */
export const plannedColor: MantineColor = 'indigo'
/** A plan whose scheduled day has passed unused. */
export const overdueColor: MantineColor = 'yellow'
/** A trick whose review has come around. */
export const dueColor: MantineColor = 'violet'
/** A bar that is a budget to stay under rather than a target to reach. */
export const limitColor: MantineColor = 'grape'
/** A limit that has been crossed: the entry is over, not failed. */
export const breachedColor: MantineColor = 'orange'
/** A duration gate's alarm, and the moment it rings. */
export const alarmColor: MantineColor = 'orange'
/** The four review grades, worst to best. */
export const reviewGradeColors = {
  fail: 'red',
  hard: 'orange',
  good: 'green',
  easy: 'teal',
} as const satisfies Record<string, MantineColor>
/** Where a pattern walk has been on the state diagram. */
export const trailColor: MantineColor = 'grape'
/** The guided tour's dimmed page around the spotlit element (drawn translucent). */
export const tourBackdropColor: MantineColor = 'dark.9'

/**
 * Tags take one of these by their id, so a tag keeps its color when
 * renamed. Categorical: fixed order, never cycled into new hues.
 */
export const tagPalette: MantineColor[] = [
  'blue',
  'grape',
  'green',
  'orange',
  'pink',
  'teal',
  'cyan',
  'yellow',
  'red',
  'indigo',
]

/**
 * Ball orbits (and props), as theme CSS variables so they follow light
 * and dark mode. Shared by every view that colors throws by orbit, so an
 * orbit reads the same everywhere.
 */
const orbitShades: MantineColor[] = [
  'blue.5',
  'red.5',
  'green.6',
  'orange.5',
  'grape.5',
  'teal.5',
  'yellow.5',
  'pink.5',
  'cyan.5',
  'lime.6',
  'indigo.5',
  'violet.5',
]
export const orbitPalette = orbitShades.map((c) => themeVar(c))
/** orbitPalette as literal colors: the pattern animator's props, so an orbit there reads as it does elsewhere. */
export const animatorPropColors = orbitShades.map(themeHex)

/** The hand-path plot (HandPathPlot): the right hand's path and the left's, where a hand stands still, and where each is now; and the props' paths behind them (MoveGrid). */
export const handPathColors = {
  hands: [themeVar('blue'), themeVar('orange')] as [string, string],
  still: themeVar('red'),
  now: 'var(--mantine-color-text)',
  props: 'var(--mantine-color-text)',
}

/** orbitPalette's fallback where no themed DOM resolves it (tests): Mantine gray-6. */
export const orbitFallbackColor = '#868e96'

/** Throw heights in the SVG state graph, by height modulo the length. */
export const edgePalette = [
  'blue.5',
  'yellow.5',
  'cyan.5',
  'green.5',
  'orange.5',
  'red.5',
  'grape.5',
  'pink.5',
].map((c) => themeVar(c))

/** State graph nodes: at rest, the next target of a walk, and already touched. */
export const graphNodeColors = {
  rest: 'gray.5',
  next: 'blue.5',
  touched: 'blue.3',
} as const satisfies Record<string, MantineColor>

/** The activity calendar, none to most practice; the first step is an empty day. */
export const activityPalette = [
  'var(--mantine-color-default-border)',
  themeVar('teal.2'),
  themeVar('teal.4'),
  themeVar('teal.6'),
  themeVar('teal.8'),
]

/** The mark on a day of the activity calendar on which a goal was achieved: gold, apart from the calendar's teal. */
export const activityAchievementColor = themeVar('yellow.6')

/**
 * A milestone, a goal that matters much more than the others: its trophy,
 * and its larger mark on the activity calendar. Orange, a step past the
 * plain goals' gold.
 */
export const milestoneColor = themeVar('orange.6')

/** The columns of a one-series chart over time (TimeBarChart), in the app's primary color. */
export const timeSeriesColor: MantineColor = 'blue'

/**
 * A trick's progression chart: each day's best in the primary color
 * like the other time series, the record it adds up to in teal, and the
 * trend through them, a dashed gray, since it is a guide rather than data,
 * and the trick's goals in a hue of their own.
 */
export const progressionColors = {
  day: timeSeriesColor,
  record: 'teal.7',
  trend: 'gray.6',
  /** Every run, a faint shade of the day's best, which is one of them. */
  run: 'blue.4',
  /** A "best" goal's target, a line across the chart, and the day the trend reaches it. */
  goal: 'grape.6',
} as const satisfies Record<string, MantineColor>

/** A session's runs of a trick as small bars: the best one in the color of a day's best. */
export const runBarColors = { best: themeVar(timeSeriesColor), run: themeVar('gray.5') }

/** The badge on a trick whose record has stopped moving: a cue, not an alarm. */
export const plateauColor: MantineColor = 'orange'

/**
 * Throw heights on a canvas, roughly the Mantine "-5" shades the SVG graph
 * uses, indexed the same way (by height, modulo the length).
 */
export const canvasEdgePalette = [
  '#4dabf7',
  '#fcc419',
  '#3bc9db',
  '#51cf66',
  '#ff922b',
  '#fa5252',
  '#cc5de8',
  '#f783ac',
]

/** The state graph walk animation (canvas): Mantine shades as literals. */
export const canvasAnimationColors = {
  token: '#e8590c',
  nodeStroke: '#495057',
  nodeFill: '#ffffff',
  visitedStroke: '#2b8a3e',
  visitedFill: '#d3f9d8',
  activeStroke: '#d9480f',
  activeFill: '#e8590c',
  label: '#212529',
  activeLabel: '#ffffff',
}

/**
 * The pattern animator's scene: the hand pads in the app's grays, and the
 * choreography editor's handles and hand paths (which keep clear of the
 * orbit colors, so they stay apart from the props' traces).
 */
export const animatorPalette: ScenePalette = {
  hands: themeHex('gray.3'),
  editor: { thr: '#4ade80', cat: '#ef5350', carryVia: '#ffb300', emptyVia: '#90a4ae' },
  handPaths: ['#0fd6b0', '#ff2ec4'],
}

/** What the promotion video is filmed on (PromoVideo), whatever the app's theme. */
export const promoBackgrounds = { light: '#ffffff', dark: themeHex('dark.7') }

/**
 * The still image of a pattern a share attaches (lib/patternImage): a light
 * card that reads in any app it lands in, whatever the sender's theme.
 */
export const patternImageColors = {
  background: '#ffffff',
  text: themeHex('dark.7'),
  dimmed: themeHex('gray.6'),
  hand: themeHex('gray.5'),
}

/** The PLZ map's radius filter circle (Leaflet takes literal colors): Mantine blue-6. */
export const mapFilterColor = '#228be6'

/** Difficulty 1 to 10, green for easy through red for hard, one shade per level. */
export function difficultyLevelColor(level: number): string {
  const hue = Math.round(130 - ((level - 1) / 9) * 130)
  return `hsl(${hue} 65% 50%)`
}

/**
 * A Markdown callout's color by its kind (lib/markdown's calloutKinds), as
 * GitHub colors its alerts: a note blue, a tip green, important purple, a
 * warning yellow, a caution red.
 */
export const calloutColors = {
  note: infoColor,
  tip: validColor,
  important: announcementColor,
  warning: warningColor,
  caution: dangerColor,
} as const satisfies Record<string, MantineColor>

/**
 * The semantic colors CSS files may use, as CSS variables on :root, e.g.
 * var(--color-danger). Registered with Mantine (main.tsx), so CSS takes its
 * colors from this file too.
 */
export const cssColorVariables: Record<string, string> = {
  '--color-danger': themeVar(dangerColor),
  // A destructive menu item's text and hover fill (dangerMenuItem.module.css).
  '--color-danger-menu-text': `light-dark(${themeVar(`${dangerColor}.9`)}, var(--mantine-color-${dangerColor}-text))`,
  '--color-danger-menu-hover': `light-dark(${themeVar(`${dangerColor}.0`)}, ${themeVar(dangerColor, 'light')})`,
  '--color-warning': themeVar(warningColor),
  '--color-accent': themeVar(accentColor),
  '--color-achieved': themeVar(achievedColor),
  // The fill of a row or card already done, e.g. a trick already added.
  '--color-achieved-light': themeVar(achievedColor, 'light'),
  '--color-open': themeVar(openGoalColor),
  '--color-mountain': themeVar(mountainColor),
  '--color-recording': themeVar(recordingColor),
  '--color-paused': themeVar(pausedColor),
  '--color-trail': themeVar(trailColor, 'light'),
  '--color-trail-text': themeVar(trailColor, 'light-color'),
  '--color-tour-backdrop': themeVar(tourBackdropColor),
  // Over a video, whatever the color scheme (practice mode's stage).
  '--color-stage-text': '#ffffff',
  '--color-stage-chip': 'rgba(20, 20, 20, 0.8)',
  '--color-stage-button': 'rgba(46, 46, 46, 0.9)',
  '--color-stage-scrim': 'rgba(0, 0, 0, 0.75)',
  '--color-stage-scrim-soft': 'rgba(0, 0, 0, 0.5)',
  '--color-stage-dim': 'rgba(0, 0, 0, 0.6)',
  '--color-stage-dim-strip': 'rgba(20, 20, 20, 0.7)',
  '--color-stage-black': '#000000',
  '--color-stage-strip': '#141414',
  '--color-stage-mark': 'rgba(255, 255, 255, 0.7)',
  '--color-stage-handle': 'rgba(255, 255, 255, 0.85)',
  '--color-stage-accent': themeVar('blue.6'),
  '--color-stage-accent-edge': themeVar('blue.5'),
  '--color-stage-live': themeVar('red.5'),
  '--color-stage-tile': '#2e2e2e',
  '--color-stage-tile-alt': '#333333',
  '--color-stage-idle-light': '#3b3b3b',
  '--color-stage-idle-dark': '#1f1f1f',
  // A callout's background and its title's color, as Mantine's light Alert
  ...Object.fromEntries(
    Object.entries(calloutColors).flatMap(([kind, color]) => [
      [`--color-callout-${kind}`, themeVar(color, 'light-color')],
      [`--color-callout-${kind}-background`, themeVar(color, 'light')],
    ]),
  ),
}

/**
 * Secondary text (`c="dimmed"`), a shade stronger than Mantine's own gray 6
 * and dark 2, which fall short of WCAG AA's 4.5:1 on the page background;
 * in dark mode a little brighter again, for more contrast.
 */
export const dimmedTextColor = { light: 'gray.7', dark: 'dark.0' } as const satisfies Record<
  'light' | 'dark',
  MantineColor
>

/** Dark mode's body text, brighter than Mantine's own dark 0 grey. */
export const darkBodyTextColor: MantineColor = 'gray.2'

/** The WCAG contrast ratio of two colors, 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** fg, darkened just enough to reach WCAG AA's 4.5:1 on bg (with a little to spare). */
function readableOn(fg: string, bg: string): string {
  let color = fg
  for (let amount = 0.02; contrastRatio(color, bg) < 4.6 && amount < 1; amount += 0.02)
    color = darken(fg, amount)
  return color
}

/**
 * Light mode's text shades of each theme color, darkened where Mantine's
 * own fall short of 4.5:1: a color as text (`c="teal"`, the -text variable,
 * shade 8) on the page, and a light variant's text (a Badge's, an Alert's:
 * -light-color, shade 9) on its shade-1 background. Yellow, orange, lime,
 * green, teal and cyan need it; red only just.
 */
export const readableTextVariables: Record<string, string> = Object.fromEntries(
  Object.entries(DEFAULT_THEME.colors).flatMap(([name, shades]) => [
    [`--mantine-color-${name}-text`, readableOn(shades[8], '#ffffff')],
    [`--mantine-color-${name}-light-color`, readableOn(shades[9], shades[1])],
  ]),
)

/**
 * Adds cssColorVariables to Mantine's CSS variables, the same in light and
 * dark mode, and sets Mantine's body, dimmed, error and colored text per scheme.
 */
export const cssVariablesResolver: CSSVariablesResolver = () => ({
  variables: cssColorVariables,
  light: {
    ...readableTextVariables,
    '--mantine-color-dimmed': themeVar(dimmedTextColor.light),
    // Mantine's red 6, 3.28:1 on white.
    '--mantine-color-error': `var(--mantine-color-${dangerColor}-text)`,
  },
  dark: {
    '--mantine-color-text': themeVar(darkBodyTextColor),
    '--mantine-color-dimmed': themeVar(dimmedTextColor.dark),
  },
})
