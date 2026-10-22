import { http, HttpResponse } from 'msw'
import type { PracticeTemplate, Tag, Trick, TrickList, User } from '../src/api/types'

const api = (path: string) => `/api/v1/${path}`
const when = '2026-01-01T00:00:00Z'

export const signedInUser: User = {
  id: '01960000-0000-7000-8000-000000000001',
  username: 'storybook',
  email: 'storybook@example.com',
  isAdmin: false,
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

/** The default: nobody signed in, which is what `auth/me` answers with a 401. */
export const signedOut = http.get(api('auth/me'), () =>
  HttpResponse.json({ detail: 'not logged in' }, { status: 401 }),
)

export const signedIn = http.get(api('auth/me'), () => HttpResponse.json(signedInUser))

/** A signed-in user without tags, lists or routines yet. */
export const nothingYet = [
  http.get(api('tags'), () => HttpResponse.json([])),
  http.get(api('lists'), () => HttpResponse.json([])),
  http.get(api('practice-templates'), () => HttpResponse.json([])),
]

const noContent = () => new HttpResponse(null, { status: 204 })

export const mswHandlers = [
  signedOut,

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
]
