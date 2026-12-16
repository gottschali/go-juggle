import { apiDocsUrl } from './api/client'
import {
  AnimatorIcon,
  ExperimentalIcon,
  ApiDocsIcon,
  AudioCounterIcon,
  DashboardIcon,
  DiagramIcon,
  ExplorerIcon,
  GeneratorIcon,
  TransformIcon,
  JugglingCardsIcon,
  LexiconIcon,
  MatrixIcon,
  MountainsIcon,
  PlzIcon,
  PracticeIcon,
  PracticeLogIcon,
  SiteswapInfoIcon,
  SiteswapToolsIcon,
  StateGraphIcon,
  TrickLibraryIcon,
  TrickListsIcon,
  VideoTrackerIcon,
  SiteswapGameIcon,
  type Icon,
} from './icons'
import type { ComponentType } from 'react'
import type { PatternFeature } from './lib/patternFeatures'
import i18next from 'i18next'

/**
 * Single source of truth for the mini apps: label, route, icon, descriptions,
 * and content. Consumed by the navigation (App.tsx), the routes (main.tsx),
 * and the siteswap tools' overview (SiteswapToolsPage.tsx) so they all stay
 * in sync.
 */
export interface AppMeta {
  id: string
  label: string
  /** Shorter label for the navigation, where the group already gives context. */
  navLabel?: string
  to: string
  Icon: Icon
  /** Short description, for the navigation and the overview pages. */
  description: string
  status?: string
  /** Longer description shown on the standalone mini-app page. */
  pageDescription?: string
  /**
   * The standalone mini-app page, imported on demand so its code (and its
   * dependencies) stay out of the entry chunk. Routes are built from this
   * in main.tsx; only the home page and the app shell load eagerly.
   */
  load?: () => Promise<{ default: ComponentType }>
  /** Skip the title/description/Container wrapper (e.g. a full-canvas harness). */
  fullBleed?: boolean
  /**
   * Sub-routes rendering the same page, relative to `to`, e.g. ":trickId"
   * for a trick's own page; the page reads the parameter.
   */
  subRoutes?: string[]
  /**
   * Set when the app opens a siteswap given as `?pattern=`: the kinds of
   * notation beyond plain async patterns it handles. The "Open in" menu lists
   * these apps, and a pattern input in one says when its notation is not
   * handled.
   */
  pattern?: { supports: PatternFeature[] }
}

/** The home page: the landing page signed out, your practice signed in. */
export const homeLink: AppMeta = {
  id: 'home',
  label: 'Home',
  to: '/',
  Icon: DashboardIcon,
  description: 'What Go Juggle offers, and your practice once signed in.',
}

/** The siteswap tools' overview: a card per tool, saying what it is for. */
export const siteswapToolsOverview: AppMeta = {
  id: 'siteswap',
  label: 'Siteswap Tools',
  navLabel: 'Overview',
  to: '/apps/siteswap',
  Icon: SiteswapToolsIcon,
  description: 'Every siteswap tool, and what each is for.',
  pageDescription: 'Analyse, generate and visualize siteswap patterns.',
  load: () => import('./pages/SiteswapToolsPage'),
}

/** The siteswap tools, in navigation order. */
export const siteswapTools: AppMeta[] = [
  {
    id: 'info',
    label: 'Siteswap Info',
    navLabel: 'Info',
    to: '/apps/info',
    Icon: SiteswapInfoIcon,
    description: 'Inspect siteswap properties and validation details.',
    pageDescription: 'Analyze siteswap patterns, computed locally in your browser.',
    pattern: { supports: ['sync', 'multiplex', 'passing', 'polyrhythm'] },
    load: () => import('./components/SiteswapInfoPanel'),
  },
  {
    id: 'generator',
    label: 'Siteswap Generator',
    navLabel: 'Generator',
    to: '/apps/generator',
    Icon: GeneratorIcon,
    description: 'Generate siteswap patterns from constraints.',
    pageDescription:
      'Generate siteswap patterns from constraints, computed locally in your browser.',
    load: () => import('./components/SiteswapGeneratorPanel'),
  },
  {
    id: 'graph',
    label: 'Siteswap Graph',
    navLabel: 'Graph',
    to: '/apps/graph',
    Icon: StateGraphIcon,
    description: 'Render a state graph for a props/height configuration.',
    pageDescription: 'Render the full state graph for a props/height configuration.',
    pattern: { supports: ['sync', 'multiplex'] },
    load: () => import('./components/SiteswapGraphPanel'),
  },
  {
    id: 'transition-grid',
    label: 'Transition Grid',
    navLabel: 'Grid',
    to: '/apps/transition-grid',
    Icon: DiagramIcon,
    description: 'Generate transition tables.',
    pageDescription:
      "Explore the state-transition diagram: highlight a siteswap's path or walk the corridors to discover patterns.",
    load: () => import('./components/TransitionGridPanel'),
  },
  {
    id: 'matrix',
    label: 'Siteswap Matrix',
    navLabel: 'Matrix',
    to: '/apps/matrix',
    Icon: MatrixIcon,
    description: 'Pick a pattern from a matrix.',
    pageDescription: "Pick a pattern by highlighting one cell per column (Probert's matrix).",
    load: () => import('./components/SiteswapMatrixPanel'),
  },
  {
    id: 'explorer',
    label: 'Siteswap Explorer',
    navLabel: 'Explorer',
    to: '/apps/explorer',
    Icon: ExplorerIcon,
    description: 'Build new patterns by swapping landing sites.',
    pageDescription: 'Swap landing sites to see how one siteswap becomes another.',
    load: () => import('./components/SiteswapExplorerPanel'),
  },
  {
    id: 'transform',
    label: 'Siteswap Transformations',
    navLabel: 'Transformations',
    to: '/apps/transform',
    Icon: TransformIcon,
    description: 'Turn a pattern into others: onto a polyrhythm, or between async and sync.',
    pageDescription:
      "Turn a pattern into others: move its throws onto a polyrhythm's beats, or slide one hand a beat between async and sync.",
    pattern: { supports: ['sync'] },
    load: () => import('./components/SiteswapTransformPanel'),
  },
  {
    id: 'cards',
    label: 'Juggling Cards',
    navLabel: 'Juggling Cards',
    to: '/apps/cards',
    Icon: JugglingCardsIcon,
    description: 'Create juggling patterns using cards.',
    pageDescription:
      'Build multiplex juggling patterns from Butler-Choi-Kim-Seo cards, or import a siteswap to see its cards.',
    pattern: { supports: ['multiplex'] },
    load: () => import('./components/JugglingCardsPanel'),
  },
  {
    id: 'lexicon',
    label: 'Lexicon',
    navLabel: 'Lexicon',
    to: '/apps/lexicon',
    Icon: LexiconIcon,
    description: 'The words of siteswap theory, each in one line.',
    pageDescription:
      'The words of siteswap theory, from prime to state graph, each defined in one line. Wherever one appears in the app, resting on it shows its definition.',
    load: () => import('./components/LexiconPanel'),
  },
]

/** The practice apps, in navigation order. */
export const practiceApps: AppMeta[] = [
  {
    id: 'practice-log',
    label: 'Practice Log',
    navLabel: 'Practice Log',
    to: '/apps/practice-log',
    Icon: PracticeLogIcon,
    description: 'Plan sessions, log practice attempts, and see your progress.',
    pageDescription:
      'Plan what to practise and keep routines you run again, log practice sessions and attempts, and let spaced repetition say which tricks are due.',
    subRoutes: ['sessions/:sessionId', 'plans/:planId', 'templates/:templateId'],
    load: () => import('./components/PracticeLogPanel'),
  },
  {
    id: 'tricks',
    label: 'Trick Library',
    navLabel: 'Trick Library',
    to: '/apps/tricks',
    Icon: TrickLibraryIcon,
    description: 'Create and organize your tricks.',
    pageDescription: 'Keep track of your trick inventory and the tricks you are learning.',
    subRoutes: [':trickId'],
    load: () => import('./components/TrickLibraryPanel'),
  },
  {
    id: 'lists',
    label: 'Trick Lists',
    navLabel: 'Trick Lists',
    to: '/apps/lists',
    Icon: TrickListsIcon,
    description: 'Collect tricks into ordered lists, set goals on them, and browse built-in ones.',
    pageDescription:
      'Collect tricks into ordered lists you can keep private, share by link or publish, set goals on the tricks you put on them, and browse the built-in lists such as the Library of Juggling.',
    subRoutes: [':listId'],
    load: () => import('./components/TrickListsPanel'),
  },
  {
    id: 'game',
    label: 'Siteswap Game',
    navLabel: 'Game',
    to: '/apps/game',
    Icon: SiteswapGameIcon,
    description: 'Key in a siteswap throw by throw, against the clock.',
    // The game introduces itself on the page (with a glossary link), so the header says nothing.
    pageDescription: '',
    subRoutes: [':mode'],
    pattern: { supports: [] },
    load: () => import('./components/SiteswapGamePanel'),
  },
  {
    id: 'video',
    label: 'Video',
    navLabel: 'Video',
    to: '/apps/video',
    Icon: VideoTrackerIcon,
    description:
      'Watch yourself juggle a few seconds late, loop back over a drop, and measure every throw.',
    pageDescription:
      'Watch yourself juggle a few seconds late, loop back over a drop, and measure every throw. The video never leaves your device.',
    load: () => import('./components/VideoPage'),
  },
]

/** The production mini apps, in navigation order. */
export const apps: AppMeta[] = [...siteswapTools, ...practiceApps]

/**
 * Experimental mini apps, shown in the navigation under a collapsed "Dev"
 * group.
 */
export const devApps: AppMeta[] = [
  {
    id: 'audio',
    label: 'Audio Counter',
    navLabel: 'Audio Counter',
    to: '/apps/audio',
    Icon: AudioCounterIcon,
    description: 'Time your juggling runs from the microphone.',
    pageDescription:
      'Times your juggling runs from the microphone. Grant mic access and start juggling: each run is timed from start to stop, with an estimate of its catches.',
    load: () => import('./components/AudioCounterPanel'),
  },
  {
    id: 'pattern-animator',
    label: 'Pattern Animator (proto)',
    navLabel: 'Pattern Animator',
    to: '/apps/pattern-animator',
    Icon: AnimatorIcon,
    description: '3D juggler animation engine prototype -- dev harness, not production.',
    pageDescription:
      '3D juggler animation engine prototype: the development harness for the animator packages.',
    load: () => import('./components/PatternAnimatorHarness'),
    fullBleed: true,
  },
  {
    id: 'plz',
    label: 'PLZ Siteswaps',
    navLabel: 'PLZ Siteswaps',
    to: '/apps/plz',
    Icon: PlzIcon,
    description: 'Swiss postal codes that are valid siteswaps.',
    pageDescription: 'Swiss postal codes that are valid siteswaps. Collect them all!',
    load: () => import('./components/PlzSiteswapsPanel'),
  },
  {
    id: 'mountains',
    label: 'Mountain Siteswaps',
    navLabel: 'Mountain Siteswaps',
    to: '/apps/mountains',
    Icon: MountainsIcon,
    description: 'Swiss mountains whose height is a valid siteswap.',
    pageDescription: 'Swiss mountains whose height in metres is a valid siteswap.',
    load: () => import('./components/MountainSiteswapsPanel'),
  },
  {
    id: 'animator',
    label: 'Graph Animator',
    navLabel: 'Graph Animator',
    to: '/apps/animator',
    Icon: AnimatorIcon,
    description: 'Preview and export a state-graph walk animation.',
    pageDescription: 'Preview and export a state-graph walk animation for a siteswap pattern.',
    load: () => import('./components/AnimatorPanel'),
  },
]

/** A link out of the SPA, shown in the navigation next to the mini apps. */
export interface ExternalLink {
  id: string
  label: string
  href: string
  Icon: Icon
}

export type NavItem = AppMeta | ExternalLink

export const isExternalLink = (item: NavItem): item is ExternalLink => 'href' in item

/** A collapsible section of the navigation. */
export interface NavGroup {
  id: string
  label: string
  Icon: Icon
  /** Expanded on first load; a group holding the current page always is. */
  defaultOpened: boolean
  items: NavItem[]
}

export const navGroups: NavGroup[] = [
  {
    id: 'tools',
    get label() {
      return i18next.t('shared.siteswapTools', 'Siteswap Tools')
    },
    Icon: SiteswapToolsIcon,
    defaultOpened: true,
    items: [siteswapToolsOverview, ...siteswapTools],
  },
  {
    id: 'practice',
    get label() {
      return i18next.t('shared.practice', 'Practice')
    },
    Icon: PracticeIcon,
    defaultOpened: true,
    items: practiceApps,
  },
  {
    id: 'dev',
    get label() {
      return i18next.t('navigation.dev', 'Dev')
    },
    Icon: ExperimentalIcon,
    defaultOpened: false,
    items: [
      {
        id: 'api-docs',
        get label() {
          return i18next.t('navigation.apiDocs', 'API Docs')
        },
        href: apiDocsUrl,
        Icon: ApiDocsIcon,
      },
      ...devApps,
    ],
  },
]

const linkableApps = [homeLink, siteswapToolsOverview, ...apps, ...devApps]

/**
 * Where an `app:` link in the app's Markdown leads: `app:generator` is the
 * generator's page, `app:info?pattern=441` the info page on 441. Naming the
 * app rather than its path keeps the link working when the path moves.
 * Undefined for a link that names no app, or that is no `app:` link.
 */
export function appHref(link: string): string | undefined {
  const match = /^app:([a-z0-9-]+)([?#].*)?$/.exec(link)
  if (!match) return undefined
  const app = linkableApps.find((candidate) => candidate.id === match[1])
  return app ? app.to + (match[2] ?? '') : undefined
}

/** The apps that open a siteswap given as `?pattern=`, in navigation order. */
export const patternApps: AppMeta[] = apps.filter((app) => app.pattern)

/** Where an app opens a pattern: its page with the pattern in the address. */
export const patternHref = (app: AppMeta, pattern: string): string =>
  `${app.to}?pattern=${encodeURIComponent(pattern)}`

/** The app whose page a path (without its query and hash) is, or undefined. */
export const appAt = (path: string): AppMeta | undefined =>
  linkableApps.find((app) => app.to === path)
