import type { EventChoreo, SimInput } from '@gojuggle/animator-core'
import { http as rawHttp, passthrough } from 'msw'
import { createOpenApiHttp } from 'openapi-msw'
import type { paths } from '../src/api/schema'
import type { AdminAnnouncement, AdminFeedback, AdminStats, AdminUser } from '../src/api/admin'
import type { Announcement } from '../src/api/announcements'
import type {
  Activity,
  Bar,
  Criterion,
  Device,
  DueTrick,
  Goal,
  ListEntry,
  ListPathway,
  Plan,
  PlanEntry,
  PracticeLog,
  PracticeSession,
  PracticeTemplate,
  Settings,
  SuggestedTrick,
  Tag,
  TagAssignment,
  Trick,
  TrickGroup,
  TrickList,
  PasskeyList,
  UnsortedRuns,
  User,
} from '../src/api/types'

/**
 * Handlers checked against the OpenAPI spec: a path, method, request body or
 * response the server does not have is a type error, so the mocks follow the
 * API. Stories override a route with the same `http`.
 */
export const http = createOpenApiHttp<paths>({ baseUrl: '/api/v1' })
const when = '2026-01-01T00:00:00Z'

export const signedInUser: User = {
  id: '01960000-0000-7000-8000-000000000001',
  username: 'storybook',
  email: 'storybook@example.com',
  isAdmin: false,
  isGuest: false,
  createdAt: when,
}

export const trick531: Trick = {
  id: '01960000-0000-7000-8000-000000000101',
  name: null,
  siteswap: '531',
  description: null,
  difficulty: 4,
  numProps: 3,
  props: 3,
  prop: null,
  owned: true,
  createdAt: when,
  updatedAt: when,
}

const tag = (n: number, name: string, color: string | null = null, isFixed = false): Tag => ({
  id: `01960000-0000-7000-8000-00000000020${n}`,
  name,
  color,
  isFixed,
})

/** The user's tags: one with a picked color, the others colored from their id, one fixed. */
export const tags: Tag[] = [
  tag(1, 'warm-up', 'teal'),
  tag(2, 'multiplex'),
  tag(3, 'performance'),
  tag(4, 'learned', null, true),
]

const list = (n: number, name: string, fields: Partial<TrickList> = {}): TrickList => ({
  id: `01960000-0000-7000-8000-00000000030${n}`,
  name,
  description: null,
  icon: null,
  visibility: 'private',
  mode: 'sequence',
  owned: true,
  owner: signedInUser.username,
  ownerProfilePublic: false,
  ownerPictureUrl: '',
  builtIn: false,
  following: false,
  followerCount: 0,
  forkCount: 0,
  itemCount: 0,
  goals: [],
  completed: false,
  totalCompletion: 0,
  relativeCompletion: 0,
  createdAt: when,
  updatedAt: when,
  ...fields,
})

/** The user's lists, and one they follow (not theirs, so not offered to save into). */
export const lists: TrickList[] = [
  list(1, 'Three-ball basics', { icon: 'NumberCircleThree', itemCount: 12 }),
  list(2, 'Show routine', { icon: '🎪', visibility: 'public', itemCount: 5 }),
  list(3, 'To learn next', { itemCount: 3 }),
  list(4, 'Mills Mess family', { owned: false, owner: 'someone', following: true }),
]

export const routines: PracticeTemplate[] = [
  {
    id: '01960000-0000-7000-8000-000000000401',
    name: 'Morning warm-up',
    description: null,
    icon: 'Fire',
    createdAt: when,
    updatedAt: when,
  },
]

// Practice: sessions, logs, goals, plans, reviews, activity. Times are
// relative to when the stories load, so a running session's clock and
// "due 2 days ago" read the same whenever they're looked at.

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString()
const daysAgo = (d: number) => minutesAgo(d * 24 * 60)

const trick = (n: number | string, siteswap: string | null, name: string | null = null): Trick => ({
  ...trick531,
  id: `01960000-0000-7000-8000-00000000010${n}`,
  siteswap,
  name,
})
export const cascade = trick(2, '3', 'Cascade')
export const trick441 = trick(3, '441')
export const millsMess = trick(4, null, "Mills' Mess")
export const communityTrickExamples = [cascade, trick441].map((example) => ({
  trick: { ...example, community: true, owned: false },
  inLibrary: false,
  archived: false,
}))

export const communityBox: Trick = {
  ...trick(8, '(4,2x)*', 'Box'),
  community: true,
  owned: false,
}

export const sharedTrick = { ...trick(9, '3', 'Learning cascade'), owned: false }
export const sharedTrickList = {
  ...lists[0],
  owned: false,
  visibility: 'shared',
} satisfies TrickList
export const sharedTrickMatch = { id: cascade.id, name: 'Cascade', props: 3, canUse: true }

const mockTrickDetail = http.get('/tricks/{id}', ({ params, response }) => {
  const match = [trick531, cascade, trick441, millsMess, communityBox].find(
    (trick) => trick.id === params.id,
  )
  return match
    ? response(200).json(match)
    : response('default').json({ type: 'about:blank', detail: 'Trick not found' }, { status: 404 })
})

export const communityPickerCatalog = http.get('/tricks/community', ({ request, response }) => {
  const params = new URL(request.url).searchParams
  const q = params.get('q')?.toLowerCase()
  const props = params.get('props')?.split(',').map(Number) ?? []
  const [min, max = min] = params.get('difficulty')?.split(',').map(Number) ?? []
  const rows = [
    { trick: communityBox, inLibrary: false, archived: false },
    { ...communityTrickExamples[0], inLibrary: true },
    { ...communityTrickExamples[1], inLibrary: true, archived: true },
  ]
  const tricks = rows.filter(
    ({ trick }) =>
      (!q || [trick.name, trick.siteswap].some((value) => value?.toLowerCase().includes(q))) &&
      (!props.length || (trick.props != null && props.includes(trick.props))) &&
      (min === undefined ||
        (trick.difficulty != null && trick.difficulty >= min && trick.difficulty <= max)),
  )
  return response(200).json({ tricks, total: tricks.length, propCounts: [3] })
})

/**
 * A list's items as they come for someone else's list (a built-in or
 * public one): shared tricks, not the user's own, which saving copies into
 * their library.
 */
export const sharedListEntries: ListEntry[] = [
  {
    ...trick(5, '51', 'Shower'),
    description: 'Every ball thrown high from one hand and passed across low from the other.',
  },
  { ...trick(6, '(4,2x)(2x,4)', 'Box'), difficulty: 5 },
  {
    ...trick(7, null, "Rubenstein's Revenge"),
    difficulty: 7,
    description: 'A cascade woven with crossing and uncrossing arms.',
  },
].map((t, i) => ({
  id: `01960000-0000-7000-8000-00000000091${i}`,
  kind: 'trick',
  trick: { ...t, owned: false },
  note: i === 0 ? 'The shortest step up from the cascade.' : undefined,
  position: `a${i}`,
  createdAt: '2026-01-01T00:00:00Z',
  goals: [],
}))

const session = (fields: Partial<PracticeSession>): PracticeSession => ({
  id: '01960000-0000-7000-8000-000000000501',
  startedAt: minutesAgo(25),
  endedAt: null,
  pausedAt: null,
  pausedSeconds: 0,
  location: null,
  note: null,
  createdAt: minutesAgo(25),
  updatedAt: minutesAgo(25),
  ...fields,
})
/** Started 25 minutes ago and going. */
export const runningSession = session({})
export const pausedSession = session({ pausedAt: minutesAgo(5) })
/** Left running for hours: the app asks when it ended. */
export const forgottenSession = session({
  startedAt: minutesAgo(5 * 60),
  location: 'the park',
})
export const endedSession = session({
  id: '01960000-0000-7000-8000-000000000502',
  startedAt: daysAgo(1),
  endedAt: minutesAgo(23 * 60),
})

const log = (n: number, t: Trick, metric: 'catches' | 'duration', value: number, ago: number) =>
  ({
    id: `01960000-0000-7000-8000-00000000060${n}`,
    trickId: t.id,
    sessionId: runningSession.id,
    metric,
    grain: 'observation',
    attempts: 1,
    sumValue: value,
    maxValue: value,
    minValue: value,
    side: null,
    prop: null,
    durationSeconds: null,
    pyramidRunId: null,
    pyramidRow: null,
    bestUnconfirmed: false,
    performedAt: minutesAgo(ago),
    createdAt: minutesAgo(ago),
    updatedAt: minutesAgo(ago),
  }) satisfies PracticeLog
export const practiceLogs: PracticeLog[] = [
  log(1, trick531, 'catches', 42, 5),
  log(2, cascade, 'duration', 95, 12),
  log(3, trick441, 'catches', 18, 20),
]
/** Logged earlier today without a session, before the running one was started. */
export const sessionlessLogs: PracticeLog[] = [
  { ...log(4, millsMess, 'catches', 12, 50), sessionId: null },
  { ...log(5, cascade, 'catches', 64, 40), sessionId: null },
]

/** The tricks the user has, least recently practiced first. */
export const suggestedTricks: SuggestedTrick[] = [
  { trick: millsMess, lastPracticedAt: null },
  { trick: trick441, lastPracticedAt: daysAgo(9) },
  { trick: cascade, lastPracticedAt: daysAgo(3) },
  { trick: trick531, lastPracticedAt: minutesAgo(5) },
]

export const frequentSuggestions: SuggestedTrick[] = [
  ...suggestedTricks.map((row) => ({
    ...row,
    recentPracticeDays: row.trick.id === cascade.id ? 24 : 1,
  })),
  ...[
    'Columns',
    'Reverse Cascade',
    'Half Shower',
    'Tennis',
    'Fountain',
    'Box',
    'Windmill',
    'Shower',
  ].map((name, i) => ({
    trick: trick((i + 32).toString(16), null, name),
    lastPracticedAt: daysAgo(6 + i),
    recentPracticeDays: 12 - i,
  })),
]

/** 441's bar is a time, so a log of catches doesn't count towards it. */
export const criteria: Criterion[] = [
  {
    id: '01960000-0000-7000-8000-000000000701',
    trickId: trick441.id,
    bar: { metric: 'duration', stat: 'best', comparator: 'gte', target: 60 },
  },
]

const goal = (fields: Partial<Goal>): Goal => ({
  id: '01960000-0000-7000-8000-000000000801',
  trickId: trick531.id,
  trick: { name: null, siteswap: '531' },
  description: 'Qualify 531 in front of the club',
  metric: null,
  stat: null,
  target: null,
  side: null,
  prop: null,
  windowSessions: null,
  deadline: null,
  listId: null,
  milestone: false,
  achieved: false,
  achievedAt: null,
  current: null,
  estimated: false,
  progress: 0,
  createdAt: daysAgo(30),
  updatedAt: daysAgo(30),
  ...fields,
})
/** Ticked off by hand: done when the user says so. */
export const customGoal = goal({})
/** Measured from logs: 100 catches of 531, 42 so far. */
export const statGoal = goal({
  id: '01960000-0000-7000-8000-000000000802',
  description: null,
  metric: 'catches',
  stat: 'best',
  target: 100,
  current: 42,
  progress: 0.42,
})
/** A milestone: the one goal on 531 that matters most, achieved last week. */
export const milestoneGoal = goal({
  id: '01960000-0000-7000-8000-000000000803',
  description: 'Run 531 for the whole club show',
  milestone: true,
  achieved: true,
  achievedAt: daysAgo(6),
  progress: 1,
})

/**
 * The first list's items, in its order: a note opening it, 531 with a note
 * and the two goals the list sets on it (one measured, one ticked off by
 * hand), then three tricks without.
 */
export const listEntries: ListEntry[] = [
  {
    id: '01960000-0000-7000-8000-000000000901',
    kind: 'note',
    position: 'Zz',
    note: 'Start here: every pattern below builds on the one before.',
    createdAt: '2026-01-01T00:00:00Z',
    goals: [],
  },
  {
    id: '01960000-0000-7000-8000-000000000902',
    kind: 'trick',
    trick: trick531,
    position: 'a0',
    note: 'Keep the 5 at eye height.',
    createdAt: '2026-01-01T00:00:00Z',
    goals: [
      { ...statGoal, listId: lists[0].id },
      { ...customGoal, id: '01960000-0000-7000-8000-000000000804', listId: lists[0].id },
    ],
  },
  {
    id: '01960000-0000-7000-8000-000000000903',
    kind: 'trick',
    trick: cascade,
    position: 'a1',
    createdAt: '2026-02-01T00:00:00Z',
    goals: [],
  },
  {
    id: '01960000-0000-7000-8000-000000000904',
    kind: 'trick',
    trick: trick441,
    position: 'a2',
    createdAt: '2026-03-01T00:00:00Z',
    goals: [],
  },
  {
    id: '01960000-0000-7000-8000-000000000905',
    kind: 'trick',
    trick: millsMess,
    position: 'a3',
    createdAt: '2026-04-01T00:00:00Z',
    goals: [],
  },
]

/** A public four-handed passing list with two tricks that share an interface. */
export const fourHandedList = {
  ...sharedTrickList,
  name: 'Named four-handed siteswaps',
  visibility: 'public',
  builtIn: true,
  itemCount: 3,
} satisfies TrickList

export const fourHandedListEntries: ListEntry[] = [
  { trick: trick(91, '966', '7 club three count'), passingInterface: 'pss', props: 7 },
  { trick: trick(92, '996', '8 club pps'), passingInterface: 'pps', props: 8 },
  { trick: trick(93, '867', 'French 3 count'), passingInterface: 'pss', props: 7 },
].map(({ trick, passingInterface, props }, i) => ({
  id: `01960000-0000-7000-8000-00000000092${i}`,
  kind: 'trick',
  position: `a${i}`,
  createdAt: '2026-01-01T00:00:00Z',
  goals: [],
  passingInterface,
  trick: { ...trick, props, owned: false },
}))

/**
 * The entries above as a learning path: the opening note, then the cascade,
 * after which 531 and 441 can be learned in either order, and Mills Mess
 * once both are known. 441 is ticked, and the 441 -> 531 edge is suggested
 * from the tricks' prerequisites.
 */
export const listPathway: ListPathway = {
  edges: [
    { from: listEntries[0].id, to: listEntries[2].id },
    { from: listEntries[2].id, to: listEntries[1].id },
    { from: listEntries[2].id, to: listEntries[3].id },
    { from: listEntries[1].id, to: listEntries[4].id },
    { from: listEntries[3].id, to: listEntries[4].id },
  ],
  ticked: [listEntries[0].id, listEntries[2].id, listEntries[3].id],
  suggestions: [{ from: listEntries[3].id, to: listEntries[1].id }],
}

export const settings: Settings = {
  colorScheme: 'auto',
  newsEmails: false,
  practiceReminders: true,
  snoozeDays: 7,
  tourCompleted: true,
  pushReminders: true,
  reminderHour: 18,
  timeZone: 'UTC',
  pushAnnouncements: true,
}

/** The server's push key (RFC 8291's example key): push can be turned on. */
export const pushKey =
  'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8'

/** A server without a push key: the profile shows the practice reminder and no notifications. */
export const withoutPush = http.get('/push/key', ({ response }) =>
  response(200).json({ publicKey: null }),
)

/** Some practice on most days of the last year, more lately, and a goal achieved last week. */
export const activity = (practicedToday = true): Activity => {
  const days: Activity['days'] = []
  for (let d = 365; d >= (practicedToday ? 0 : 1); d--) {
    if ((d * 7) % 5 === 0 && d > 3) continue
    const date = new Date(Date.now() - d * 86_400_000)
    const minutes = ((d * 37) % 70) + (d < 60 ? 20 : 0)
    days.push({
      date: date.toLocaleDateString('sv'),
      logs: Math.max(1, Math.round(minutes / 6)),
      sessions: 1,
      seconds: minutes * 60,
    })
  }
  const lastWeek = new Date(Date.now() - 6 * 86_400_000).toLocaleDateString('sv')
  return {
    days,
    achievements: [{ date: lastWeek, goal: goal({ achieved: true, achievedAt: daysAgo(6) }) }],
    streak: { current: practicedToday ? 4 : 3, longest: 21, practicedToday },
  }
}

export const dueTricks: DueTrick[] = [
  {
    trick: trick441,
    dueAt: daysAgo(2),
    intervalDays: 6,
    ease: 2.3,
    lapses: 1,
    lastReviewedAt: daysAgo(8),
  },
  {
    trick: cascade,
    dueAt: minutesAgo(60),
    intervalDays: null,
    ease: null,
    lapses: 0,
    lastReviewedAt: null,
  },
]

const plan = (n: number, fields: Partial<Plan>): Plan => ({
  id: `01960000-0000-7000-8000-00000000090${n}`,
  scheduledFor: null,
  templateId: null,
  location: null,
  note: null,
  createdAt: daysAgo(2),
  updatedAt: daysAgo(2),
  ...fields,
})
export const upNextPlan = plan(1, {})
export const plans: Plan[] = [
  upNextPlan,
  plan(2, {
    scheduledFor: new Date(Date.now() + 86_400_000).toLocaleDateString('sv'),
    note: 'Club night',
  }),
  plan(3, { scheduledFor: daysAgo(3).slice(0, 10) }),
]

const planEntry = (n: number, t: Trick, done = false): PlanEntry => ({
  id: `01960000-0000-7000-8000-00000000095${n}`,
  kind: 'trick',
  trickId: t.id,
  trick: t,
  note: null,
  bar: null,
  alarm: false,
  fromOverride: false,
  done,
  achieved: null,
  breached: null,
  completedAt: done ? minutesAgo(10) : null,
  isLimit: null,
  remaining: null,
  ringsAt: null,
  skippedAt: null,
  pyramid: null,
})
/** The API sends a null bar, though the spec types it as an object (huma does not mark a pointer nullable). */
export const planEntryBody = (e: PlanEntry) => ({ ...e, bar: e.bar as Bar })

export const planEntries: PlanEntry[] = [planEntry(1, cascade, true), planEntry(2, trick531)]

// Trick library: the rows of a library table, tags on them, and tricks
// that turn out to be one pattern.

/** A library's rows: the practice tricks, with more props and difficulties to sort and filter by. */
export const libraryRows: SuggestedTrick[] = [
  ...suggestedTricks,
  {
    trick: { ...trick('5', '97531', 'Cascade 5 (97531)'), props: 5, difficulty: 8 },
    lastPracticedAt: null,
  },
  {
    trick: { ...trick('6', '[33]', 'Multiplex cascade'), difficulty: 6 },
    lastPracticedAt: daysAgo(40),
  },
  { trick: { ...trick('7', '51', 'Shower'), difficulty: 5 }, lastPracticedAt: daysAgo(1) },
]

/** Which tag is on which trick: 531 is a warm-up and a performance trick. */
export const tagAssignments: TagAssignment[] = [
  { trickId: trick531.id, tagId: tags[0].id },
  { trickId: trick531.id, tagId: tags[2].id },
  { trickId: cascade.id, tagId: tags[0].id },
  { trickId: millsMess.id, tagId: tags[2].id },
]

/** 1663, 3166 and 6631 are rotations of one pattern: three tricks to merge into one. */
export const duplicateGroup: TrickGroup = {
  pattern: '6631',
  tricks: [
    { ...trick('8', '6631', 'Box variation'), props: 4 },
    { ...trick('9', '1663'), props: 4, difficulty: 7 },
    { ...trick('a', '3166'), props: 4 },
  ],
}

/** The default: nobody signed in, which is what `auth/me` answers with a 204. */
export const signedOut = http.get('/auth/me', ({ response }) => response(204).empty())

export const signedIn = http.get('/auth/me', ({ response }) => response(200).json(signedInUser))

/** A guest: signed in with no email yet (ADR 0004), a week old. */
export const guestUser: User = {
  ...signedInUser,
  username: 'Lazy-Tennis-Killerbunny',
  email: '',
  isGuest: true,
  createdAt: new Date(Date.now() - 8 * 24 * 3_600_000).toISOString(),
}

export const signedInGuest = http.get('/auth/me', ({ response }) => response(200).json(guestUser))

/** The same user as an admin, for the admin page. */
export const signedInAdmin = http.get('/auth/me', ({ response }) =>
  response(200).json({ ...signedInUser, isAdmin: true }),
)

export const adminStats: AdminStats = {
  users: 42,
  banned: 1,
  activeDay: 5,
  activeWeek: 12,
  activeMonth: 30,
  guests: 8,
  guestsActiveDay: 2,
  guestsActiveWeek: 4,
  guestsActiveMonth: 7,
  newWeek: 3,
  newsEmails: 9,
  signups: [
    { week: '2025-12-22T00:00:00Z', signups: 2 },
    { week: '2025-12-29T00:00:00Z', signups: 5 },
  ],
}

export const adminUsers: AdminUser[] = [
  {
    id: signedInUser.id,
    email: signedInUser.email,
    username: signedInUser.username,
    isAdmin: true,
    createdAt: when,
    lastSeenAt: when,
    bannedAt: null,
    tricks: 12,
    logs: 80,
  },
]

/** Feedback from the form: a signed-in user's, a visitor's with an address, one resolved. */
export const feedbackMessages: AdminFeedback[] = [
  {
    id: '01960000-0000-7000-8000-0000000000f1',
    message: 'Could the trainer count down before it starts?',
    email: null,
    username: 'storybook',
    userEmail: 'storybook@example.com',
    page: '/help',
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64)',
    createdAt: when,
    resolvedAt: null,
  },
  {
    id: '01960000-0000-7000-8000-0000000000f2',
    message: 'Love the state graph!\nA dark theme for the animator would be nice.',
    email: 'visitor@example.com',
    username: null,
    userEmail: null,
    page: '/about',
    userAgent: 'Mozilla/5.0 (iPhone)',
    createdAt: when,
    resolvedAt: null,
  },
  {
    id: '01960000-0000-7000-8000-0000000000f3',
    message: 'The 441 animation looked wrong.',
    trickId: trick441.id,
    email: null,
    username: null,
    userEmail: null,
    page: '/apps/animator',
    userAgent: 'Mozilla/5.0',
    createdAt: when,
    resolvedAt: when,
  },
]

/** An admin's announcement of a new feature, with a page of the app to read more on. */
export const exampleAnnouncement: Announcement = {
  id: '01960000-0000-7000-8000-0000000000a1',
  title: 'Practice reminders on your phone',
  body: 'Go Juggle can now remind you to practise, even with the app closed.',
  link: '/changelog',
  publishAt: when,
  expiresAt: null,
}

/** The admin page's announcements: one scheduled, one live, one expired. */
export const adminAnnouncements: AdminAnnouncement[] = [
  {
    id: '01960000-0000-7000-8000-0000000000a2',
    title: 'Planned downtime on Sunday',
    body: 'The server is down for an upgrade from 8:00 to 9:00 UTC.',
    link: null,
    publishAt: '2099-01-01T00:00:00Z',
    expiresAt: '2099-01-08T00:00:00Z',
    author: 'storybook',
    createdAt: when,
    dismissals: 0,
  },
  { ...exampleAnnouncement, author: 'storybook', createdAt: when, dismissals: 12 },
  {
    id: '01960000-0000-7000-8000-0000000000a3',
    title: 'Welcome to the new practice log',
    body: '',
    link: 'https://example.com/blog/practice-log',
    publishAt: '2025-06-01T00:00:00Z',
    expiresAt: '2025-07-01T00:00:00Z',
    author: null,
    createdAt: '2025-06-01T00:00:00Z',
    dismissals: 40,
  },
]

/** An announcement is showing: the header's bell lists it. */
export const withAnnouncement = http.get('/announcements', ({ response }) =>
  response(200).json([exampleAnnouncement]),
)

/** A signed-in user without tags, lists, routines, plans or practice yet. */
export const nothingYet = [
  http.get('/tags', ({ response }) => response(200).json([])),
  http.get('/lists', ({ response }) => response(200).json([])),
  http.get('/practice-templates', ({ response }) => response(200).json([])),
  http.get('/practice-plans', ({ response }) => response(200).json([])),
  http.get('/practice-logs', ({ response }) => response(200).json([])),
  http.get('/practice-logs/sessionless', ({ response }) => response(200).json([])),
  http.get('/tricks/{id}/logs', ({ response }) => response(200).json([])),
  http.get('/practice-reviews/due', ({ response }) => response(200).json([])),
  http.get('/stats/summary', ({ response }) =>
    response(200).json({
      sessionsWithLogs: 12,
      totalAttempts: 340,
      totalLogs: 96,
      tricksPracticed: 7,
    }),
  ),
  http.get('/stats/activity', ({ response }) =>
    response(200).json({
      days: [],
      achievements: [],
      streak: { current: 0, longest: 0, practicedToday: false },
    } satisfies Activity),
  ),
]

/** A paired watch. */
export const watch: Device = {
  id: '01960000-0000-7000-8000-000000000901',
  name: 'Juggle Watch, Fenix 7X Pro',
  createdAt: daysAgo(12),
  lastUsedAt: daysAgo(1),
}

/** Runs a watch recorded in the ended session without knowing their trick. */
export const unsortedRuns: UnsortedRuns[] = [
  {
    sessionId: endedSession.id,
    name: '',
    siteswap: '531',
    props: 3,
    prop: null,
    suggestion: trick531,
    runs: [
      { n: 3, performedAt: daysAgo(1), seconds: 12, catches: null, handCatches: 20 },
      { n: 4, performedAt: daysAgo(1), seconds: 17.4, catches: null, handCatches: 29 },
    ],
  },
  {
    sessionId: endedSession.id,
    name: 'Penguin catches',
    siteswap: '',
    props: 3,
    prop: null,
    runs: [{ n: 5, performedAt: daysAgo(1), seconds: 21, catches: null, handCatches: null }],
  },
]

/**
 * The account's passkeys: two, one used. Credential ids are base64url, as the
 * browser's WebAuthn signals check.
 */
export const passkeyList: PasskeyList = {
  rpId: 'localhost',
  userId: 'AZAKXQAAcACAAAAAAAAAAA',
  passkeys: [
    {
      id: '01890a5d-0000-7000-8000-0000000000a1',
      name: 'iCloud Keychain',
      createdAt: '2026-11-02T09:00:00Z',
      lastUsedAt: '2026-12-20T18:30:00Z',
      credentialId: 'dGVzdC1jcmVkLTE',
    },
    {
      id: '01890a5d-0000-7000-8000-0000000000a2',
      name: 'Google Password Manager',
      createdAt: '2026-12-01T12:00:00Z',
      credentialId: 'dGVzdC1jcmVkLTI',
    },
  ],
}

export const mswHandlers = [
  signedOut,

  // The log-in form starts a passkey sign-in for the email field's autofill,
  // which then waits for a passkey nobody picks.
  http.post('/auth/passkey/login-options', ({ response }) =>
    response(200).json({
      ceremony: '01890a5d-0000-7000-8000-0000000000c1',
      options: {
        challenge: 'Y2hhbGxlbmdlLWZvci1zdG9yeWJvb2s',
        rpId: 'localhost',
        userVerification: 'preferred',
      },
    }),
  ),
  http.get('/auth/passkeys', ({ response }) => response(200).json(passkeyList)),

  // The siteswap module is the real one, served from public/wasm.
  rawHttp.get('/wasm/*', () => passthrough()),
  // Vite's own modules (a lazily imported virtual:glossary is /@id/__x00__virtual:glossary)
  // are requested through the worker too, and are not the app's API.
  rawHttp.get('/@id/*', () => passthrough()),
  rawHttp.get('/@vite/*', () => passthrough()),
  rawHttp.get('/@fs/*', () => passthrough()),

  http.get('/devices', ({ response }) => response(200).json([])),
  http.get('/unsorted-runs', ({ response }) => response(200).json([])),
  http.get('/tags', ({ response }) => response(200).json(tags)),
  http.post('/tags', async ({ request, response }) => {
    const { id, name } = await request.json()
    return response(201).json({ id, name, color: null, isFixed: false } satisfies Tag)
  }),
  http.patch('/tags/{id}', ({ params, response }) =>
    response(200).json(tags.find((t) => t.id === params.id) ?? tags[0]),
  ),
  http.delete('/tags/{id}', ({ response }) => response(204).empty()),
  http.post('/tricks/{id}/tags/{tagId}', ({ response }) => response(204).empty()),
  http.delete('/tricks/{id}/tags/{tagId}', ({ response }) => response(204).empty()),

  http.get('/lists', ({ response }) => response(200).json(lists)),
  http.post('/lists', async ({ request, response }) => {
    const fields = await request.json()
    return response(201).json(list(9, fields.name ?? 'New list', fields))
  }),
  // The first list already holds the trick.
  http.get('/tricks/{id}/lists', ({ response }) => response(200).json([lists[0].id])),
  http.get('/lists/{id}/items', ({ response }) => response(200).json(listEntries)),
  http.post('/lists/{id}/items', async ({ request, response }) => {
    const item = await request.json()
    const trick = [trick531, cascade, trick441, millsMess].find((t) => t.id === item.trickId)
    return response(200).json({
      id: item.id,
      kind: trick ? 'trick' : 'note',
      position: 'a9',
      note: item.note,
      createdAt: '2026-05-01T00:00:00Z',
      trick,
      goals: [],
    })
  }),
  http.get('/lists/{id}/pathway', ({ response }) => response(200).json(listPathway)),
  http.put('/lists/{id}/mode', async ({ params, request, response }) => {
    const { mode } = await request.json()
    return response(200).json({ ...lists[0], id: params.id, mode })
  }),
  http.put('/lists/{id}/edges/{from}/{to}', ({ response }) => response(204).empty()),
  http.delete('/lists/{id}/edges/{from}/{to}', ({ response }) => response(204).empty()),
  http.put('/lists/{id}/items/{itemId}/tick', ({ response }) => response(204).empty()),
  http.delete('/lists/{id}/items/{itemId}/tick', ({ response }) => response(204).empty()),
  http.put('/lists/{id}/items/{itemId}/note', ({ response }) => response(204).empty()),
  http.delete('/lists/{id}/items/{itemId}', ({ response }) => response(204).empty()),
  http.post('/lists/{id}/items/{itemId}/move', ({ response }) =>
    response(200).json({ position: 'a1V' }),
  ),
  http.put('/lists/{id}/tricks/{trickId}', ({ response }) => response(204).empty()),
  http.put('/lists/{id}/order', ({ response }) => response(204).empty()),
  http.delete('/lists/{id}/tricks/{trickId}', ({ response }) => response(204).empty()),

  http.get('/practice-templates', ({ response }) => response(200).json(routines)),
  http.post('/practice-templates', async ({ request, response }) => {
    const { id, name } = await request.json()
    return response(201).json({ ...routines[0], id, name })
  }),
  http.post('/practice-templates/{id}/plan', ({ response }) => response(201).json(plans[1])),

  // Trick library
  http.get('/tags/assignments', ({ response }) => response(200).json(tagAssignments)),
  // Owned and readable alike: the stories' tricks are all the user's own.
  http.get('/tricks', ({ response }) =>
    response(200).json([trick531, cascade, trick441, millsMess]),
  ),
  http.get('/tricks/{id}/links', ({ response }) => response(200).json([])),
  http.get('/tricks/{id}/records', ({ response }) => response(200).json({ records: [] })),
  http.post('/tricks/{id}/copy', async ({ request, response }) =>
    response(201).json({ ...trick531, id: (await request.json()).id, owned: true }),
  ),
  http.get('/tricks/duplicates', ({ response }) => response(200).json([duplicateGroup])),
  http.post('/tricks/{id}/merge', ({ response }) => response(200).json(duplicateGroup.tricks[0])),
  http.put('/tricks/{id}/animation', async ({ request, response }) =>
    response(200).json({ ...millsMess, animation: await request.json() }),
  ),
  http.delete('/tricks/{id}/animation', ({ response }) => response(200).json(millsMess)),
  http.post('/tricks', async ({ request, response }) =>
    response(201).json({ ...trick531, ...(await request.json()) }),
  ),
  http.post('/lists/{id}/siteswaps', async ({ request, response }) =>
    response(200).json({ added: (await request.json()).notations?.length ?? 0, reused: [] }),
  ),
  http.post('/auth/guest', ({ response }) => response(200).json(guestUser)),
  http.post('/auth/login', async ({ request, response }) =>
    (await request.json()).email === signedInUser.email
      ? response(200).json(signedInUser)
      : response('default').json(
          {
            type: 'about:blank',
            title: 'Unauthorized',
            status: 401,
            detail: 'Wrong email or password',
          },
          { status: 401 },
        ),
  ),

  // Practice
  http.get('/practice-sessions', ({ response }) =>
    response(200).json([runningSession, endedSession]),
  ),
  http.get('/practice-sessions/{id}/logs', ({ response }) => response(200).json(practiceLogs)),
  http.patch('/practice-sessions/{id}/end', ({ response }) =>
    response(200).json({ ...runningSession, endedAt: new Date().toISOString() }),
  ),
  http.patch('/practice-sessions/{id}/pause', ({ response }) =>
    response(200).json({ ...runningSession, pausedAt: new Date().toISOString() }),
  ),
  http.patch('/practice-sessions/{id}/resume', ({ response }) =>
    response(200).json(runningSession),
  ),
  http.patch('/practice-sessions/{id}/times', ({ response }) => response(200).json(endedSession)),
  http.get('/practice-logs', ({ response }) => response(200).json(practiceLogs)),
  http.get('/practice-logs/sessionless', ({ response }) => response(200).json(sessionlessLogs)),
  http.get('/tricks/{id}/logs', ({ response }) => response(200).json(practiceLogs)),
  http.post('/practice-sessions/{id}/logs', async ({ params, request, response }) => {
    const { logIds } = await request.json()
    return response(200).json(
      sessionlessLogs
        .filter((l) => logIds?.includes(l.id))
        .map((l) => ({ ...l, sessionId: params.id })),
    )
  }),
  http.post('/practice-logs', async ({ request, response }) =>
    response(201).json({ ...practiceLogs[0], ...(await request.json()) }),
  ),
  http.patch('/practice-logs/{id}', ({ response }) => response(200).json(practiceLogs[0])),
  http.patch('/goals/{id}', async ({ request, response }) =>
    response(200).json({ ...statGoal, ...((await request.json()) as Partial<Goal>) }),
  ),
  http.get('/tricks/least-recent', ({ response }) => response(200).json(suggestedTricks)),
  communityPickerCatalog,
  mockTrickDetail,
  http.put('/tricks/{id}/snooze', ({ response }) =>
    response(200).json({ until: new Date(Date.now() + 7 * 86_400_000).toISOString() }),
  ),
  http.get('/practice-criteria', ({ response }) => response(200).json(criteria)),
  http.get('/settings', ({ response }) => response(200).json(settings)),
  http.patch('/settings', async ({ request, response }) =>
    response(200).json({ ...settings, ...((await request.json()) as Partial<Settings>) }),
  ),
  http.get('/push/key', ({ response }) => response(200).json({ publicKey: pushKey })),
  http.put('/push/subscriptions', ({ response }) => response(204).empty()),
  http.delete('/push/subscriptions', ({ response }) => response(204).empty()),
  http.post('/push/test', ({ response }) => response(200).json({ sent: 2 })),
  http.get('/stats/summary', ({ response }) =>
    response(200).json({
      sessionsWithLogs: 12,
      totalAttempts: 340,
      totalLogs: 96,
      tricksPracticed: 7,
    }),
  ),
  http.get('/stats/activity', ({ response }) => response(200).json(activity())),
  http.get('/practice-reviews/due', ({ response }) => response(200).json(dueTricks)),
  http.post('/goals/{id}/achieve', ({ response }) =>
    response(200).json({ ...customGoal, achieved: true, achievedAt: new Date().toISOString() }),
  ),
  http.get('/practice-plans', ({ response }) => response(200).json(plans)),
  http.get('/practice-plans/up-next', ({ response }) => response(200).json(upNextPlan)),
  http.get('/practice-sessions/{id}/plan', ({ response }) =>
    response(200).json(planEntries.map(planEntryBody)),
  ),
  http.post('/practice-sessions/{id}/plan', ({ response }) =>
    response(201).json(planEntryBody(planEntries[1])),
  ),
  http.post('/practice-plans', ({ response }) => response(201).json(plans[1])),

  http.post('/feedback', ({ response }) => response(204).empty()),

  // None by default, so a story's header has no bell unless it asks
  // for one (withAnnouncement).
  http.get('/announcements', ({ response }) => response(200).json([])),
  http.put('/announcements/{id}/dismissed', ({ response }) => response(204).empty()),

  http.get('/admin/stats', ({ response }) => response(200).json(adminStats)),
  http.get('/admin/users', ({ response }) => response(200).json(adminUsers)),
  http.get('/admin/feedback', ({ request, response }) =>
    response(200).json(
      new URL(request.url).searchParams.get('resolved') === 'true'
        ? feedbackMessages
        : feedbackMessages.filter((f) => !f.resolvedAt),
    ),
  ),
  http.put('/admin/feedback/{id}/resolved', ({ response }) => response(204).empty()),
  http.delete('/admin/feedback/{id}/resolved', ({ response }) => response(204).empty()),
  http.get('/admin/announcements', ({ response }) => response(200).json(adminAnnouncements)),
  http.post('/admin/announcements', ({ response }) => response(201).json(exampleAnnouncement)),
  http.delete('/admin/announcements/{id}', ({ response }) => response(204).empty()),
]

export const previewCommunityPracticeImport = http.post(
  '/import/practice-csv/preview',
  ({ response }) =>
    response(200).json({
      tricks: [
        {
          name: '3 ball cascade',
          siteswap: '3',
          existingTrickId: cascade.id,
          existingName: 'Cascade',
          community: true,
          logs: [{ metric: 'catches', value: 42, performedAt: when }],
          videos: ['https://example.com/cascade-record'],
          notes: [],
        },
      ],
      skipped: [],
    }),
)

/**
 * The 3 cascade as the animator reads it (SimInput, the siteswap engine's
 * ladder over a full period), for stories that draw an animation's data
 * without the wasm engine: each beat a hand throws a 3 to the other.
 */
export const cascadeInput: SimInput = {
  period: 1,
  fullPeriod: 6,
  throws: Array.from({ length: 6 }, (_, beat) => ({
    beat,
    hand: beat % 2,
    index: 0,
    height: 3,
    to: (beat + 1) % 2,
    prop: beat % 3,
    orbit: 0,
  })),
}

/**
 * The cascade's hands as a movement of a pattern's own (EventChoreo), for
 * stories of the choreography editor: a slot a hand, the right hand's carry
 * passing one point.
 */
export const cascadeMovement: EventChoreo = {
  period: 2,
  events: [
    [{ thr: [7, 0, 100], cat: [33, 0, 100], carryVia: [[22, 0, 90]], emptyVia: [[22, 0, 108]] }],
    [{ thr: [-7, 0, 100], cat: [-33, 0, 100], carryVia: [], emptyVia: [[-22, 0, 108]] }],
  ],
}
