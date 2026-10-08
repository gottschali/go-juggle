// The app's colors, under names that say what they mean rather than what
// they look like, so one meaning always gets one color: dangerColor
// wherever something is deleted or went wrong, achievedColor wherever a
// goal is reached, ... Components take colors from here only (an ESLint
// rule rejects color literals elsewhere, and a test does the same for the
// CSS files); to color something new, add a semantic name below.
//
// Most are Mantine theme colors (a name, optionally with a shade), which
// Mantine resolves per color scheme. Canvas and three.js drawing can't
// read CSS variables, so their palettes are literal values.

import type { CSSVariablesResolver, MantineColor } from '@mantine/core'

/**
 * A Mantine color as a CSS variable, for style objects, SVG, and CSS:
 * themeVar('red.7') is var(--mantine-color-red-7). Without a shade it is
 * the color's filled variant (or the given one), which Mantine adapts to
 * dark mode: themeVar('teal') is var(--mantine-color-teal-filled).
 */
export function themeVar(color: MantineColor, variant: 'filled' | 'light' | 'light-color' = 'filled'): string {
  const [name, shade] = color.split('.')
  return shade ? `var(--mantine-color-${name}-${shade})` : `var(--mantine-color-${name}-${variant})`
}

// Status
/** Deleting, destructive actions, and errors. */
export const dangerColor: MantineColor = 'red'
/** Something to look at before going on: a large graph, a stale session. */
export const warningColor: MantineColor = 'yellow'
/** Neutral, secondary things: private, cancel, unset. */
export const neutralColor: MantineColor = 'gray'
/** Information: a notice that needs no action. */
export const infoColor: MantineColor = 'blue'
/** A highlighted value or the selected item, in the app's accent. */
export const accentColor: MantineColor = 'blue'
/** The text shade of warningColor, readable on the page. */
export const warningTextColor: MantineColor = 'yellow.8'

// Progress: goals, projects, the PLZ challenge
/** A goal achieved, a project or challenge done. */
export const achievedColor: MantineColor = 'teal'
/** Progress short of done, drawn on top of achievedColor's share. */
export const partialColor: MantineColor = 'teal.3'
/** The text shade of partialColor, readable on the page. */
export const partialTextColor: MantineColor = 'teal.5'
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
/** A prime pattern (one that visits no state twice). */
export const primeColor: MantineColor = 'teal'
/** A composite pattern, the opposite of prime. */
export const compositeColor: MantineColor = 'grape'

// Tricks and lists
/** Heights a generated pattern must not use, and must use. */
export const excludedHeightColor: MantineColor = 'red.7'
export const requiredHeightColor: MantineColor = 'green.7'
/** The props picker: chosen, previewed (hovered), and not chosen. */
export const ballColors = { chosen: 'blue.6', preview: 'blue.4', off: 'gray.4' } as const satisfies Record<string, MantineColor>
/** The juggling cards: throws and their arcs, other props, the card being thrown from. */
export const cardColors = { throw: 'red.6', prop: 'gray.6', active: 'blue.6' } as const satisfies Record<string, MantineColor>

/** A trick's published difficulty. */
export const difficultyColor: MantineColor = 'orange'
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
/** Recording, live: the audio counter, the animator's export. */
export const recordingColor: MantineColor = 'red'
/** Experimental, not finished: the dev mini apps. */
export const experimentalColor: MantineColor = 'yellow'
/** A practice streak, and the reminder to keep it. */
export const streakColor: MantineColor = 'orange'
/** A streak that is over. */
export const streakOffColor: MantineColor = 'gray.5'
/** A practice session that is paused. */
export const pausedColor: MantineColor = 'gray.5'
/** Where a pattern walk has been on the state diagram. */
export const trailColor: MantineColor = 'grape'
/** The three balls of the loading animation. */
export const loaderBallColors = ['blue', 'grape.5', 'cyan.5'] as const satisfies MantineColor[]

/**
 * Tags take one of these by their id, so a tag keeps its color when
 * renamed. Categorical: fixed order, never cycled into new hues.
 */
export const tagPalette: MantineColor[] = ['blue', 'grape', 'green', 'orange', 'pink', 'teal', 'cyan', 'yellow', 'red', 'indigo']

/**
 * Ball orbits (and props), as theme CSS variables so they follow light
 * and dark mode. Shared by every view that colors throws by orbit, so an
 * orbit reads the same everywhere.
 */
export const orbitPalette = [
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
].map((c) => themeVar(c))

/** orbitPalette's fallback where no themed DOM resolves it (tests): Mantine gray-6. */
export const orbitFallbackColor = '#868e96'

/** Throw heights in the SVG state graph, by height modulo the length. */
export const edgePalette = ['blue.5', 'yellow.5', 'cyan.5', 'green.5', 'orange.5', 'red.5', 'grape.5', 'pink.5'].map((c) =>
  themeVar(c),
)

/** State graph nodes: at rest, the next target of a walk, and already touched. */
export const graphNodeColors = { rest: 'gray.5', next: 'blue.5', touched: 'blue.3' } as const satisfies Record<string, MantineColor>

/** The ladder diagram's lines: normal, and dimmed when another orbit is picked. */
export const ladderStrokeColors = { normal: 'gray.5', dimmed: 'gray.3' } as const satisfies Record<string, MantineColor>

/** The activity calendar, none to most practice; the first step is an empty day. */
export const activityPalette = [
  'var(--mantine-color-default-border)',
  themeVar('teal.2'),
  themeVar('teal.4'),
  themeVar('teal.6'),
  themeVar('teal.8'),
]

/**
 * Throw heights on a canvas, roughly the Mantine "-5" shades the SVG graph
 * uses, indexed the same way (by height, modulo the length).
 */
export const canvasEdgePalette = ['#4dabf7', '#fcc419', '#3bc9db', '#51cf66', '#ff922b', '#fa5252', '#cc5de8', '#f783ac']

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

/** The pattern animator's editor overlay (mirrors animator-react's mount.ts palette). */
export const animatorEditorColors = {
  throw: '#4ade80',
  catch: '#ef5350',
  carryVia: '#ffb300',
  emptyVia: '#90a4ae',
  rightHand: '#0fd6b0',
  leftHand: '#ff2ec4',
}

/**
 * The error page's look, as Mantine shades: it renders outside the theme's
 * components, as a self-contained card.
 */
export const errorPageColors = {
  ink: 'gray.9',
  muted: 'gray.6',
  faint: 'gray.5',
  codeInk: 'gray.4',
  codeBackground: 'gray.9',
  background: 'gray.0',
  button: 'gray.7',
  buttonBorder: 'gray.3',
  buttonHover: 'gray.1',
  accent: 'blue.6',
  accentHover: 'blue.7',
  danger: 'red.5',
  dangerBackground: 'red.0',
  dangerBorder: 'red.2',
  dangerLight: 'red.3',
  ballRed: 'red.6',
  ballDark: 'gray.9',
  ballBlue: 'blue.6',
} as const satisfies Record<string, MantineColor>

/** The PLZ map's radius filter circle (Leaflet takes literal colors): Mantine blue-6. */
export const mapFilterColor = '#228be6'

/** Difficulty 1 to 10, green for easy through red for hard, one shade per level. */
export function difficultyLevelColor(level: number): string {
  const hue = Math.round(130 - ((level - 1) / 9) * 130)
  return `hsl(${hue} 65% 50%)`
}

/**
 * The semantic colors CSS files may use, as CSS variables on :root, e.g.
 * var(--color-danger). Registered with Mantine (main.tsx), so CSS takes its
 * colors from this file too.
 */
export const cssColorVariables: Record<string, string> = {
  '--color-danger': themeVar(dangerColor),
  '--color-warning': themeVar(warningColor),
  '--color-accent': themeVar(accentColor),
  '--color-achieved': themeVar(achievedColor),
  '--color-open': themeVar(openGoalColor),
  '--color-recording': themeVar(recordingColor),
  '--color-paused': themeVar(pausedColor),
  '--color-trail': themeVar(trailColor, 'light'),
  '--color-trail-text': themeVar(trailColor, 'light-color'),
  '--color-loader-ball-1': themeVar(loaderBallColors[0]),
  '--color-loader-ball-2': themeVar(loaderBallColors[1]),
  '--color-loader-ball-3': themeVar(loaderBallColors[2]),
}

/** Adds cssColorVariables to Mantine's CSS variables, the same in light and dark mode. */
export const cssVariablesResolver: CSSVariablesResolver = () => ({
  variables: cssColorVariables,
  light: {},
  dark: {},
})
