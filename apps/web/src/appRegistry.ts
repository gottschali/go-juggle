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
  RecordIcon,
  ReviewIcon,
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
   * Sub-routes that are views of the app's own page rather than pages below
   * it, e.g. "slide" for one of its tools: the same page renders them and
   * reads which from the path, and the header keeps the app's own title
   * instead of naming the app as the way back.
   */
  viewRoutes?: string[]
  /**
   * Set when the app opens a siteswap given as `?pattern=`: the kinds of
   * notation beyond plain async patterns it handles. The "Open in" menu lists
   * these apps, and a pattern input in one says when its notation is not
   * handled.
   */
  pattern?: { supports: PatternFeature[] }
}

/** An app's text, kept in the translation file under `nav.<id>`. */
type AppText = 'label' | 'navLabel' | 'description' | 'pageDescription'

/** The camel-case key part for an app id: "transition-grid" is "transitionGrid". */
export const appTextKey = (id: string) => id.replace(/-(\w)/g, (_, c: string) => c.toUpperCase())

/**
 * Gives an app its translated label and descriptions, read when shown, so
 * they follow the language. `navLabel` and `pageDescription` are optional:
 * without a key, the navigation uses `label` and the page `description`.
 */
function translated(app: Omit<AppMeta, AppText>): AppMeta {
  const key = (field: AppText) => `nav.${appTextKey(app.id)}.${field}`
  const text = (field: AppText) =>
    i18next.exists(key(field)) ? i18next.t(key(field) as never) : undefined
  return Object.defineProperties(app as AppMeta, {
    label: { get: () => text('label') ?? '', enumerable: true },
    navLabel: { get: () => text('navLabel'), enumerable: true },
    description: { get: () => text('description') ?? '', enumerable: true },
    pageDescription: { get: () => text('pageDescription'), enumerable: true },
  })
}

/** The home page: the landing page signed out, your practice signed in. */
export const homeLink = translated({
  id: 'home',
  to: '/',
  Icon: DashboardIcon,
})

/** The siteswap tools' overview: a card per tool, saying what it is for. */
export const siteswapToolsOverview = translated({
  id: 'siteswap',
  to: '/apps/siteswap',
  Icon: SiteswapToolsIcon,
  load: () => import('./pages/SiteswapToolsPage'),
})

/** The siteswap tools, in navigation order. */
export const siteswapTools: AppMeta[] = [
  translated({
    id: 'info',
    to: '/apps/info',
    Icon: SiteswapInfoIcon,
    pattern: { supports: ['sync', 'multiplex', 'passing', 'polyrhythm', 'prechac'] },
    load: () => import('./components/SiteswapInfoPanel'),
  }),
  translated({
    id: 'generator',
    to: '/apps/generator',
    Icon: GeneratorIcon,
    load: () => import('./components/SiteswapGeneratorPanel'),
  }),
  translated({
    id: 'graph',
    to: '/apps/graph',
    Icon: StateGraphIcon,
    pattern: { supports: ['sync', 'multiplex'] },
    load: () => import('./components/SiteswapGraphPanel'),
  }),
  translated({
    id: 'transition-grid',
    to: '/apps/transition-grid',
    Icon: DiagramIcon,
    load: () => import('./components/TransitionGridPanel'),
  }),
  translated({
    id: 'matrix',
    to: '/apps/matrix',
    Icon: MatrixIcon,
    load: () => import('./components/SiteswapMatrixPanel'),
  }),
  translated({
    id: 'explorer',
    to: '/apps/explorer',
    Icon: ExplorerIcon,
    load: () => import('./components/SiteswapExplorerPanel'),
  }),
  translated({
    id: 'transform',
    to: '/apps/transform',
    Icon: TransformIcon,
    pattern: { supports: ['sync'] },
    // A tool each; prechac takes PrechacThis's ?pattern=[p(4.5,1,7),...]&persons=2
    viewRoutes: ['retime', 'slide', 'sprung', 'prechac', 'rearrange'],
    load: () => import('./components/SiteswapTransformPanel'),
  }),
  translated({
    id: 'cards',
    to: '/apps/cards',
    Icon: JugglingCardsIcon,
    pattern: { supports: ['multiplex'] },
    load: () => import('./components/JugglingCardsPanel'),
  }),
  translated({
    id: 'lexicon',
    to: '/apps/lexicon',
    Icon: LexiconIcon,
    load: () => import('./components/LexiconPanel'),
  }),
]

/** The practice apps, in navigation order. */
export const practiceApps: AppMeta[] = [
  translated({
    id: 'practice-log',
    to: '/apps/practice-log',
    Icon: PracticeLogIcon,
    subRoutes: ['sessions/:sessionId', 'plans/:planId', 'templates/:templateId'],
    load: () => import('./components/PracticeLogPanel'),
  }),
  translated({
    id: 'tricks',
    to: '/apps/tricks',
    Icon: TrickLibraryIcon,
    subRoutes: [':trickId'],
    load: () => import('./components/TrickLibraryPanel'),
  }),
  translated({
    id: 'lists',
    to: '/apps/lists',
    Icon: TrickListsIcon,
    subRoutes: [':listId'],
    load: () => import('./components/TrickListsPanel'),
  }),
  translated({
    id: 'game',
    to: '/apps/game',
    Icon: SiteswapGameIcon,
    // The game introduces itself on the page (with a glossary link), so the header says nothing.
    subRoutes: [':mode'],
    pattern: { supports: [] },
    load: () => import('./components/SiteswapGamePanel'),
  }),
  translated({
    id: 'video',
    to: '/apps/video',
    Icon: VideoTrackerIcon,
    load: () => import('./components/VideoPage'),
  }),
]

/** The production mini apps, in navigation order. */
export const apps: AppMeta[] = [...siteswapTools, ...practiceApps]

/**
 * Experimental mini apps, shown in the navigation under a collapsed "Dev"
 * group.
 */
export const devApps: AppMeta[] = [
  translated({
    id: 'audio',
    to: '/apps/audio',
    Icon: AudioCounterIcon,
    load: () => import('./components/AudioCounterPanel'),
  }),
  // A local review harness for the animator's tricks, and the promotion video: development builds only.
  ...(import.meta.env.DEV
    ? [
        translated({
          id: 'animation-review',
          to: '/apps/dev/animation-review',
          Icon: ReviewIcon,
          load: () => import('./components/AnimationReview'),
          fullBleed: true,
        }),
        // Plays and records the promotion video.
        translated({
          id: 'promo-video',
          to: '/apps/dev/promo-video',
          Icon: RecordIcon,
          load: () => import('./components/PromoVideo'),
          fullBleed: true,
        }),
      ]
    : []),
  translated({
    id: 'pattern-animator',
    to: '/apps/pattern-animator',
    Icon: AnimatorIcon,
    load: () => import('./components/PatternAnimatorHarness'),
    fullBleed: true,
  }),
  translated({
    id: 'plz',
    to: '/apps/plz',
    Icon: PlzIcon,
    load: () => import('./components/PlzSiteswapsPanel'),
  }),
  translated({
    id: 'mountains',
    to: '/apps/mountains',
    Icon: MountainsIcon,
    load: () => import('./components/MountainSiteswapsPanel'),
  }),
  translated({
    id: 'animator',
    to: '/apps/animator',
    Icon: AnimatorIcon,
    load: () => import('./components/AnimatorPanel'),
  }),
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
      return i18next.t('app.siteswapTools')
    },
    Icon: SiteswapToolsIcon,
    defaultOpened: true,
    items: [siteswapToolsOverview, ...siteswapTools],
  },
  {
    id: 'practice',
    get label() {
      return i18next.t('common.practice')
    },
    Icon: PracticeIcon,
    defaultOpened: true,
    items: practiceApps,
  },
  {
    id: 'dev',
    get label() {
      return i18next.t('app.dev')
    },
    Icon: ExperimentalIcon,
    defaultOpened: false,
    items: [
      {
        id: 'api-docs',
        get label() {
          return i18next.t('app.aPIDocs')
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
 * generator's page, `app:info?pattern=441` the info page on 441, and
 * `app:transform/prechac` one of an app's views (`viewRoutes`). Naming the
 * app rather than its path keeps the link working when the path moves.
 * Undefined for a link that names no app or view, or that is no `app:` link.
 */
export function appHref(link: string): string | undefined {
  const match = /^app:([a-z0-9-]+)(?:\/([a-z0-9-]+))?([?#].*)?$/.exec(link)
  if (!match) return undefined
  const [, id, view, rest = ''] = match
  const app = linkableApps.find((candidate) => candidate.id === id)
  if (!app) return undefined
  if (!view) return app.to + rest
  return app.viewRoutes?.includes(view) ? `${app.to}/${view}${rest}` : undefined
}

/** The apps that open a siteswap given as `?pattern=`, in navigation order. */
export const patternApps: AppMeta[] = apps.filter((app) => app.pattern)

/** Where an app opens a pattern: its page with the pattern in the address. */
export const patternHref = (app: AppMeta, pattern: string): string =>
  `${app.to}?pattern=${encodeURIComponent(pattern)}`

/** The app whose page a path (without its query and hash) is, or undefined. */
export const appAt = (path: string): AppMeta | undefined =>
  linkableApps.find((app) => app.to === path)
