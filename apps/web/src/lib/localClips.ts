import { queryOptions } from '@tanstack/react-query'
import { createStore, del, promisifyRequest, set } from 'idb-keyval'
import { uuidv7 } from './uuid'

// Never part of the trick's links, persisted query cache, or sync outbox.
// Array keys let one range cover a whole account or just one of its tricks.
const clips = createStore('gojuggle-local-clips', 'clips')
const range = (...prefix: string[]) => IDBKeyRange.bound(prefix, [...prefix, []])

export interface LocalClip {
  id: string
  savedAt: string
  video: Blob
  label: string
  startSeconds?: number
}

export const clipQueries = {
  all: (userId: string) => ['local-clips', userId] as const,
  forTrick: (userId: string, trickId: string) =>
    queryOptions({
      queryKey: [...clipQueries.all(userId), trickId],
      queryFn: async (): Promise<LocalClip[]> => {
        const rows = await clips('readonly', (store) =>
          promisifyRequest<LocalClip[]>(store.getAll(range(userId, trickId))),
        )
        return rows.reverse()
      },
      networkMode: 'always',
      gcTime: 0,
      retry: false,
    }),
  count: (userId: string) =>
    queryOptions({
      queryKey: [...clipQueries.all(userId), 'count'],
      queryFn: () =>
        clips('readonly', (store) => promisifyRequest<number>(store.count(range(userId)))),
      networkMode: 'always',
      retry: false,
    }),
}

export async function saveClip(
  userId: string,
  trickId: string,
  video: Blob,
  label: string,
  startSeconds?: number,
  previous?: LocalClip,
) {
  const clip: LocalClip = {
    id: previous?.id ?? uuidv7(),
    savedAt: previous?.savedAt ?? new Date().toISOString(),
    // A slice of a File can still depend on its original path in Chromium.
    // Read the bytes into an independent Blob before opening the transaction.
    // This Response only consumes a local stream, it makes no HTTP request.
    video:
      previous?.video ??
      (await new Response(video.stream(), {
        headers: { 'Content-Type': video.type },
      }).blob()),
    label: label.trim(),
    startSeconds,
  }
  await set([userId, trickId, clip.id], clip, clips)
  return clip
}

export const deleteClip = (userId: string, trickId: string, id: string) =>
  del([userId, trickId, id], clips)

export const clearClips = (userId: string) =>
  clips('readwrite', (store) => {
    store.delete(range(userId))
    return promisifyRequest(store.transaction)
  })

// Move the guest's copies in one transaction, just like its pending practice.
// Only the guest's own choice to keep their data permits an account change.
export const moveGuestClips = (guestId: string, accountId: string) =>
  moveClips([guestId], [accountId])

export const moveTrickClips = (userId: string, source: string, target: string) =>
  moveClips([userId, source], [userId, target])

function moveClips(from: string[], to: string[]) {
  return clips('readwrite', (store) => {
    const cursor = store.openCursor(range(...from))
    cursor.onsuccess = () => {
      const row = cursor.result
      if (!row) return
      const tail = (row.key as string[]).slice(from.length)
      store.add(row.value, [...to, ...tail])
      row.delete()
      row.continue()
    }
    return promisifyRequest(store.transaction)
  })
}
