import { http, HttpResponse, passthrough } from 'msw'
import type { AdminAnnouncement, AdminFeedback, AdminStats, AdminUser } from '../src/api/admin'
import type { Announcement } from '../src/api/announcements'
import type {
  Activity,
  Criterion,
  DueTrick,
  Goal,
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
  TrickAnimation,
  TrickGroup,
  TrickList,
  User,
} from '../src/api/types'

const api = (path: string) => `/api/v1/${path}`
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
  owned: true,
  owner: signedInUser.username,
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
    durationSeconds: null,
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
export const withoutPush = http.get(api('push/key'), () => HttpResponse.json({ publicKey: null }))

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
})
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
export const signedOut = http.get(api('auth/me'), () => new HttpResponse(null, { status: 204 }))

export const signedIn = http.get(api('auth/me'), () => HttpResponse.json(signedInUser))

/** A guest: signed in with no email yet (ADR 0004), a week old. */
export const guestUser: User = {
  ...signedInUser,
  username: 'guest-k3j9x2ab',
  email: '',
  isGuest: true,
  createdAt: new Date(Date.now() - 8 * 24 * 3_600_000).toISOString(),
}

export const signedInGuest = http.get(api('auth/me'), () => HttpResponse.json(guestUser))

/** The same user as an admin, for the admin page. */
export const signedInAdmin = http.get(api('auth/me'), () =>
  HttpResponse.json({ ...signedInUser, isAdmin: true }),
)

export const adminStats: AdminStats = {
  users: 42,
  banned: 1,
  activeDay: 5,
  activeWeek: 12,
  activeMonth: 30,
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
export const withAnnouncement = http.get(api('announcements'), () =>
  HttpResponse.json([exampleAnnouncement]),
)

/** A signed-in user without tags, lists, routines, plans or practice yet. */
export const nothingYet = [
  http.get(api('tags'), () => HttpResponse.json([])),
  http.get(api('lists'), () => HttpResponse.json([])),
  http.get(api('practice-templates'), () => HttpResponse.json([])),
  http.get(api('practice-plans'), () => HttpResponse.json([])),
  http.get(api('practice-logs'), () => HttpResponse.json([])),
  http.get(api('practice-logs/sessionless'), () => HttpResponse.json([])),
  http.get(api('tricks/:id/logs'), () => HttpResponse.json([])),
  http.get(api('practice-reviews/due'), () => HttpResponse.json([])),
  http.get(api('stats/activity'), () =>
    HttpResponse.json({
      days: [],
      achievements: [],
      streak: { current: 0, longest: 0, practicedToday: false },
    } satisfies Activity),
  ),
]

const noContent = () => new HttpResponse(null, { status: 204 })

export const mswHandlers = [
  signedOut,

  // The siteswap module is the real one, served from public/wasm.
  http.get('/wasm/*', () => passthrough()),

  http.get(api('tags'), () => HttpResponse.json(tags)),
  http.post<never, { id: string; name: string }>(api('tags'), async ({ request }) => {
    const { id, name } = await request.json()
    return HttpResponse.json({ id, name, color: null, isFixed: false } satisfies Tag)
  }),
  http.patch(api('tags/:id'), ({ params }) =>
    HttpResponse.json(tags.find((t) => t.id === params.id) ?? tags[0]),
  ),
  http.delete(api('tags/:id'), noContent),
  http.post(api('tricks/:trickId/tags/:tagId'), noContent),
  http.delete(api('tricks/:trickId/tags/:tagId'), noContent),

  http.get(api('lists'), () => HttpResponse.json(lists)),
  http.post<never, Partial<TrickList>>(api('lists'), async ({ request }) => {
    const fields = await request.json()
    return HttpResponse.json(list(9, fields.name ?? 'New list', fields))
  }),
  // The first list already holds the trick.
  http.get(api('tricks/:trickId/lists'), () => HttpResponse.json([lists[0].id])),
  http.put(api('lists/:listId/items/:trickId'), noContent),
  http.delete(api('lists/:listId/items/:trickId'), noContent),

  http.get(api('practice-templates'), () => HttpResponse.json(routines)),
  http.post<never, { id: string; name: string }>(api('practice-templates'), async ({ request }) => {
    const { id, name } = await request.json()
    return HttpResponse.json({ ...routines[0], id, name })
  }),
  http.post(api('practice-templates/:id/plan'), () => HttpResponse.json(plans[1])),

  // Trick library
  http.get(api('tags/assignments'), () => HttpResponse.json(tagAssignments)),
  // Owned and readable alike: the stories' tricks are all the user's own.
  http.get(api('tricks'), () => HttpResponse.json([trick531, cascade, trick441, millsMess])),
  http.get(api('tricks/duplicates'), () => HttpResponse.json([duplicateGroup])),
  http.post(api('tricks/:id/merge'), () => HttpResponse.json(duplicateGroup.tricks[0])),
  http.put<never, TrickAnimation>(api('tricks/:id/animation'), async ({ request }) =>
    HttpResponse.json({ ...millsMess, animation: await request.json() }),
  ),
  http.delete(api('tricks/:id/animation'), () => HttpResponse.json(millsMess)),
  http.post<never, Partial<Trick>>(api('tricks'), async ({ request }) =>
    HttpResponse.json({ ...trick531, ...(await request.json()) }),
  ),
  http.post<{ listId: string }, { notations: string[] }>(
    api('lists/:listId/siteswaps'),
    async ({ request }) =>
      HttpResponse.json({ added: (await request.json()).notations.length, reused: [] }),
  ),
  http.post<never, { email: string }>(api('auth/login'), async ({ request }) =>
    (await request.json()).email === signedInUser.email
      ? HttpResponse.json(signedInUser)
      : HttpResponse.json({ detail: 'Wrong email or password' }, { status: 401 }),
  ),

  // Practice
  http.get(api('practice-sessions'), () => HttpResponse.json([runningSession, endedSession])),
  http.get(api('practice-sessions/:id/logs'), () => HttpResponse.json(practiceLogs)),
  http.patch(api('practice-sessions/:id/end'), () =>
    HttpResponse.json({ ...runningSession, endedAt: new Date().toISOString() }),
  ),
  http.patch(api('practice-sessions/:id/pause'), () =>
    HttpResponse.json({ ...runningSession, pausedAt: new Date().toISOString() }),
  ),
  http.patch(api('practice-sessions/:id/resume'), () => HttpResponse.json(runningSession)),
  http.patch(api('practice-sessions/:id/times'), () => HttpResponse.json(endedSession)),
  http.get(api('practice-logs'), () => HttpResponse.json(practiceLogs)),
  http.get(api('practice-logs/sessionless'), () => HttpResponse.json(sessionlessLogs)),
  http.get(api('tricks/:id/logs'), () => HttpResponse.json(practiceLogs)),
  http.post<{ id: string }, { logIds: string[] }>(
    api('practice-sessions/:id/logs'),
    async ({ params, request }) => {
      const { logIds } = await request.json()
      return HttpResponse.json(
        sessionlessLogs
          .filter((l) => logIds.includes(l.id))
          .map((l) => ({ ...l, sessionId: params.id })),
      )
    },
  ),
  http.post<never, PracticeLog>(api('practice-logs'), async ({ request }) =>
    HttpResponse.json({ ...practiceLogs[0], ...(await request.json()) }),
  ),
  http.patch(api('practice-logs/:id'), () => HttpResponse.json(practiceLogs[0])),
  http.patch(api('goals/:id'), async ({ request }) =>
    HttpResponse.json({ ...statGoal, ...((await request.json()) as Partial<Goal>) }),
  ),
  http.get(api('tricks/least-recent'), () => HttpResponse.json(suggestedTricks)),
  http.put(api('tricks/:id/snooze'), () =>
    HttpResponse.json({ until: new Date(Date.now() + 7 * 86_400_000).toISOString() }),
  ),
  http.get(api('practice-criteria'), () => HttpResponse.json(criteria)),
  http.get(api('settings'), () => HttpResponse.json(settings)),
  http.patch(api('settings'), async ({ request }) =>
    HttpResponse.json({ ...settings, ...((await request.json()) as Partial<Settings>) }),
  ),
  http.get(api('push/key'), () => HttpResponse.json({ publicKey: pushKey })),
  http.put(api('push/subscriptions'), noContent),
  http.delete(api('push/subscriptions'), noContent),
  http.post(api('push/test'), () => HttpResponse.json({ sent: 2 })),
  http.get(api('stats/activity'), () => HttpResponse.json(activity())),
  http.get(api('practice-reviews/due'), () => HttpResponse.json(dueTricks)),
  http.post(api('goals/:id/achieve'), () =>
    HttpResponse.json({ ...customGoal, achieved: true, achievedAt: new Date().toISOString() }),
  ),
  http.get(api('practice-plans'), () => HttpResponse.json(plans)),
  http.get(api('practice-plans/up-next'), () => HttpResponse.json(upNextPlan)),
  http.get(api('practice-sessions/:id/plan'), () => HttpResponse.json(planEntries)),
  http.post(api('practice-sessions/:id/plan'), () => HttpResponse.json(planEntries[1])),
  http.post(api('practice-plans'), () => HttpResponse.json(plans[1])),

  http.post(api('feedback'), noContent),

  // None by default, so a story's header has no bell unless it asks
  // for one (withAnnouncement).
  http.get(api('announcements'), () => HttpResponse.json([])),
  http.put(api('announcements/:id/dismissed'), noContent),

  http.get(api('admin/stats'), () => HttpResponse.json(adminStats)),
  http.get(api('admin/users'), () => HttpResponse.json(adminUsers)),
  http.get(api('admin/feedback'), ({ request }) =>
    HttpResponse.json(
      new URL(request.url).searchParams.get('resolved') === 'true'
        ? feedbackMessages
        : feedbackMessages.filter((f) => !f.resolvedAt),
    ),
  ),
  http.put(api('admin/feedback/:id/resolved'), noContent),
  http.delete(api('admin/feedback/:id/resolved'), noContent),
  http.get(api('admin/announcements'), () => HttpResponse.json(adminAnnouncements)),
  http.post(api('admin/announcements'), () => HttpResponse.json(exampleAnnouncement)),
  http.delete(api('admin/announcements/:id'), noContent),
]
