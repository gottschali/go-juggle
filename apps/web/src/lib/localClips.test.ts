import 'fake-indexeddb/auto'
import { QueryClient } from '@tanstack/react-query'
import { expect, it } from 'vitest'
import {
  clearClips,
  moveGuestClips,
  moveTrickClips,
  clipQueries,
  deleteClip,
  saveClip,
} from './localClips'
import { isPersistedQuery } from './persistedQueries'

const file = new File(['clip bytes'], 'camera-roll-42.webm', { type: 'video/webm' })
const read = (user: string, trick: string) =>
  new QueryClient().fetchQuery(clipQueries.forTrick(user, trick))

it('keeps a separate copy per account and trick, outside the synced trick data', async () => {
  const a = await saveClip('owner', 'one', file, ' First ', 0)
  await saveClip('owner', 'two', file, 'Second', 2)
  await saveClip('other', 'one', file, 'Other')
  expect(isPersistedQuery(clipQueries.forTrick('owner', 'one').queryKey)).toBe(false)
  const [clip] = await read('owner', 'one')
  expect(clip).toMatchObject({ id: a.id, label: 'First', startSeconds: 0 })
  expect(clip.video).not.toHaveProperty('name')
  expect(await clip.video.text()).toBe('clip bytes')
  expect((await read('owner', 'two'))[0].startSeconds).toBe(2)
  await clearClips('owner')
  expect(await read('owner', 'one')).toEqual([])
  expect(await read('owner', 'two')).toEqual([])
  expect(await read('other', 'one')).toHaveLength(1)
})

it('edits one cue and deletes one copy without changing other clips', async () => {
  const first = await saveClip('me', 'trick', file, 'A', 2)
  const next = await saveClip('me', 'trick', file, 'B')
  await saveClip('me', 'trick', first.video, 'New', undefined, first)
  const clips = await read('me', 'trick')
  expect(clips).toHaveLength(2)
  expect(clips.find((c) => c.id === first.id)).toMatchObject({
    label: 'New',
    startSeconds: undefined,
    savedAt: first.savedAt,
  })
  await deleteClip('me', 'trick', first.id)
  expect((await read('me', 'trick')).map((c) => c.id)).toEqual([next.id])
})

it('moves kept guest clips without replacing the account’s own copy', async () => {
  await saveClip('guest', 't', file, 'Guest')
  await saveClip('member', 't', file, 'Member')
  await moveGuestClips('guest', 'member')
  expect(await read('guest', 't')).toEqual([])
  expect((await read('member', 't')).map((c) => c.label).sort()).toEqual(['Guest', 'Member'])
})

it('moves only this user’s clips to an existing community trick', async () => {
  await saveClip('publisher', 'personal', file, 'A')
  await saveClip('publisher', 'community', file, 'B')
  await saveClip('reader', 'personal', file, 'C')
  await moveTrickClips('publisher', 'personal', 'community')
  expect(await read('publisher', 'personal')).toEqual([])
  expect((await read('publisher', 'community')).map((c) => c.label).sort()).toEqual(['A', 'B'])
  expect(await read('reader', 'personal')).toHaveLength(1)
})
