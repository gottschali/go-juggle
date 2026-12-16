// The guided tour of the app's core flow (#151): what each step asks for,
// where it happens, and which event completes it. The app reports those
// events here: mutations tag themselves with `meta: { tourEvent }`, which
// the query client's mutation cache passes on, and the few steps that
// aren't a mutation (searching the library) emit directly. The tour UI
// itself is GuidedTour.

import { trickHref } from './routes'
import i18next from 'i18next'

/** Something the user did that a tour step may be waiting for. */
export type TourEventName =
  | 'trick-created'
  | 'trick-copied'
  | 'trick-saved'
  | 'trick-updated'
  | 'library-searched'
  | 'goal-created'
  | 'goal-listed'
  | 'practice-logged'

export interface TourEvent {
  name: TourEventName
  /** What the mutation returned (a trick, goal, list, log), or the event's own payload. */
  data?: unknown
  /** What the mutation was called with. */
  variables?: unknown
}

type Listener = (event: TourEvent) => void
const listeners = new Set<Listener>()

/** Reports an event to the tour, if one is listening. */
export function emitTourEvent(event: TourEvent): void {
  for (const listener of listeners) listener(event)
}

/** Listens for tour events; returns the unsubscribe. */
export function onTourEvent(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** What the tour has learned along the way: the trick and goal it's about. */
export interface TourContext {
  trickId?: string
  goalId?: string
}

export interface TourStep {
  id: string
  title: string
  body: string
  /** The page the step happens on, for the "take me there" button. */
  route: (ctx: TourContext) => string
  /** Elements to spotlight, as CSS selectors: the first one on the page wins. */
  targets: (ctx: TourContext) => string[]
  /**
   * A step that takes a few pages, in order. The user is at the last one
   * whose `at` matches the page; it spotlights its own targets.
   */
  substeps?: TourSubstep[]
  /** The context after an event that completes this step, or null if it doesn't. */
  complete: (event: TourEvent, ctx: TourContext) => TourContext | null
}

export interface TourSubstep {
  text: string
  at: (pathname: string) => boolean
  targets: string[]
}

/** Where the user is within a step's substeps: the last one matching the page, else the first. */
export function currentSubstep(step: TourStep, pathname: string): number {
  const subs = step.substeps ?? []
  for (let i = subs.length - 1; i >= 0; i--) if (subs[i].at(pathname)) return i
  return 0
}

/** What a step spotlights on this page: its current substep's targets, or its own. */
export function stepTargets(step: TourStep, ctx: TourContext, pathname: string): string[] {
  return step.substeps ? step.substeps[currentSubstep(step, pathname)].targets : step.targets(ctx)
}

const tour = (name: string, extra = '') => `[data-tour="${name}"]${extra}`

const idOf = (value: unknown): string | undefined => {
  if (value && typeof value === 'object' && 'id' in value && typeof value.id === 'string')
    return value.id
  return undefined
}

const field = (value: unknown, key: string): unknown =>
  value && typeof value === 'object' && key in value
    ? (value as Record<string, unknown>)[key]
    : undefined

const trickRoute = (ctx: TourContext) => (ctx.trickId ? trickHref(ctx.trickId) : '/apps/tricks')

export const tourSteps: TourStep[] = [
  {
    id: 'create-trick',
    get title() {
      return i18next.t('help.createATrick', 'Create a trick')
    },
    get body() {
      return i18next.t(
        'help.yourLibraryHoldsTheTricksYouPracticeType',
        'Your library holds the tricks you practice. Type a name (or a siteswap, like 531) and add it.',
      )
    },
    route: () => '/apps/tricks',
    targets: () => [tour('new-trick')],
    complete: (event, ctx) =>
      event.name === 'trick-created' ? { ...ctx, trickId: idOf(event.data) } : null,
  },
  {
    id: 'copy-trick',
    get title() {
      return i18next.t('help.addATrickFromAList', 'Add a trick from a list')
    },
    get body() {
      return i18next.t(
        'help.listsAreFullOfTricksOthersHaveDescribed',
        'Lists are full of tricks others have described. Add one to your library to practice it.',
      )
    },
    route: () => '/apps/lists',
    targets: () => [tour('copy-trick'), tour('builtin-lists')],
    substeps: [
      {
        get text() {
          return i18next.t(
            'help.openABuiltinListLikeJugglingBasics',
            'Open a built-in list, like Juggling basics.',
          )
        },
        at: (pathname) => pathname === '/apps/lists',
        targets: [tour('builtin-lists')],
      },
      {
        get text() {
          return i18next.t('help.openATrickOnIt', 'Open a trick on it.')
        },
        at: (pathname) => /^\/apps\/lists\/[^/]+$/.test(pathname),
        targets: [tour('list-entries', ' [data-card]'), tour('list-entries', ' tbody tr')],
      },
      {
        get text() {
          return i18next.t(
            'help.pressAddToPutItInYourLibrary',
            'Press Add to put it in your library.',
          )
        },
        at: (pathname) => /^\/apps\/tricks\/[^/]+$/.test(pathname),
        targets: [tour('copy-trick')],
      },
    ],
    complete: (event, ctx) =>
      event.name === 'trick-saved' || event.name === 'trick-copied'
        ? { ...ctx, trickId: idOf(event.data) }
        : null,
  },
  {
    id: 'edit-trick',
    get title() {
      return i18next.t('help.fixAMistake', 'Fix a mistake')
    },
    get body() {
      return i18next.t(
        'help.yourCopyIsYoursToChangeRenameItOrAddA',
        'Your copy is yours to change. Rename it, or add a description or difficulty, and save.',
      )
    },
    route: trickRoute,
    targets: () => [tour('trick-edit-form'), tour('edit-trick')],
    complete: (event, ctx) =>
      event.name === 'trick-updated' ? { ...ctx, trickId: idOf(event.data) ?? ctx.trickId } : null,
  },
  {
    id: 'search',
    get title() {
      return i18next.t('help.findItAgain', 'Find it again')
    },
    get body() {
      return i18next.t(
        'help.asYourLibraryGrowsTheSearchFindsATrickBy',
        'As your library grows, the search finds a trick by name or siteswap. Search for the one you just edited.',
      )
    },
    route: () => '/apps/tricks',
    targets: () => [tour('trick-search')],
    complete: (event, ctx) => {
      if (event.name !== 'library-searched') return null
      const search = field(event.data, 'search')
      const ids = field(event.data, 'trickIds')
      if (typeof search !== 'string' || search.trim() === '' || !Array.isArray(ids)) return null
      // Any hit will do when an earlier step was skipped.
      const found = ctx.trickId ? ids.includes(ctx.trickId) : ids.length > 0
      return found ? ctx : null
    },
  },
  {
    id: 'create-goal',
    get title() {
      return i18next.t('help.setAGoal', 'Set a goal')
    },
    get body() {
      return i18next.t(
        'help.aGoalIsSomethingToAimForLike100CatchesOr',
        'A goal is something to aim for, like 100 catches or a minute of juggling. Pick a suggestion or set your own.',
      )
    },
    route: trickRoute,
    targets: () => [tour('goals')],
    complete: (event, ctx) => {
      if (event.name !== 'goal-created') return null
      const trickId = field(event.data, 'trickId')
      return {
        trickId: typeof trickId === 'string' ? trickId : ctx.trickId,
        goalId: idOf(event.data),
      }
    },
  },
  {
    id: 'add-to-list',
    get title() {
      return i18next.t('help.putItOnAList', 'Put it on a list')
    },
    get body() {
      return i18next.t(
        'help.aListGroupsTheTricksAndGoalsYouWorkOn',
        'A list groups the tricks and goals you work on together. Put your goal on one of your own lists.',
      )
    },
    route: trickRoute,
    targets: (ctx) => [
      ...(ctx.goalId ? [tour('goal-lists', `[data-tour-goal="${ctx.goalId}"]`)] : []),
      tour('goal-lists'),
    ],
    // Taking the goal back off a list is not putting it on one.
    complete: (event, ctx) =>
      event.name === 'goal-listed' && field(event.variables, 'add') !== false ? ctx : null,
  },
  {
    id: 'log-practice',
    get title() {
      return i18next.t('help.logAPractice', 'Log a practice')
    },
    get body() {
      return i18next.t(
        'help.juggledItLogHowItWentTheCatchesYouMadeOr',
        'Juggled it? Log how it went: the catches you made, or how long you kept it going (the timer can time it).',
      )
    },
    route: trickRoute,
    targets: () => [tour('log-practice')],
    complete: (event, ctx) => (event.name === 'practice-logged' ? ctx : null),
  },
]

/** How far the user got: -1 before starting, tourSteps.length once through. */
export interface TourProgress {
  step: number
  ctx: TourContext
}

/** The step before the first: the welcome card. */
export const TOUR_WELCOME = -1
const progressKey = (userId: string) => `guided-tour:${userId}`

/** The user's progress through the tour on this device. */
export function loadTourProgress(userId: string): TourProgress {
  try {
    const stored = JSON.parse(
      localStorage.getItem(progressKey(userId)) ?? 'null',
    ) as TourProgress | null
    if (stored && typeof stored.step === 'number') return stored
  } catch {
    // Unreadable progress starts the tour over.
  }
  return { step: TOUR_WELCOME, ctx: {} }
}

export function saveTourProgress(userId: string, progress: TourProgress | null) {
  try {
    if (progress) localStorage.setItem(progressKey(userId), JSON.stringify(progress))
    else localStorage.removeItem(progressKey(userId))
  } catch {
    // Private mode: the progress lasts as long as the page.
  }
}

/** Forgets how far the user got, so a rerun starts at the welcome. */
export function resetTourProgress(userId: string) {
  saveTourProgress(userId, null)
}
