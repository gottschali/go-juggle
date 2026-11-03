import type { OutboxEntry, OutboxStore } from './types'

const DB_NAME = 'gojuggle-outbox'
const STORE = 'entries'

const request = <T>(req: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'))
  })

/** The outbox in IndexedDB, keyed by an auto-incrementing seq. */
export function indexedDbStore(factory: IDBFactory = indexedDB): OutboxStore {
  let opened: Promise<IDBDatabase> | undefined
  const open = () =>
    (opened ??= new Promise<IDBDatabase>((resolve, reject) => {
      const req = factory.open(DB_NAME, 1)
      req.onupgradeneeded = () =>
        req.result.createObjectStore(STORE, { keyPath: 'seq', autoIncrement: true })
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'))
    }))
  const objects = async (mode: IDBTransactionMode) =>
    (await open()).transaction(STORE, mode).objectStore(STORE)

  return {
    async add(entry) {
      const key = await request((await objects('readwrite')).add(entry))
      return { ...entry, seq: key as number }
    },
    async all() {
      return request((await objects('readonly')).getAll() as IDBRequest<OutboxEntry[]>)
    },
    async put(entry) {
      await request((await objects('readwrite')).put(entry))
    },
    async remove(seq) {
      await request((await objects('readwrite')).delete(seq))
    },
  }
}

/** The outbox in memory: for tests, and where IndexedDB is missing (it is lost on reload). */
export function memoryStore(): OutboxStore {
  const entries = new Map<number, OutboxEntry>()
  let next = 1
  return {
    async add(entry) {
      const stored = { ...entry, seq: next++ }
      entries.set(stored.seq, stored)
      return stored
    },
    async all() {
      return [...entries.values()].sort((a, b) => a.seq - b.seq)
    },
    async put(entry) {
      entries.set(entry.seq, entry)
    },
    async remove(seq) {
      entries.delete(seq)
    },
  }
}
