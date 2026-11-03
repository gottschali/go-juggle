import { apiClient } from '../../api/client'
import { createOutbox } from './outbox'
import { indexedDbStore, memoryStore } from './store'
import type { OutboxEntry, SendResult } from './types'

const sender = apiClient.extend({ retry: 0, throwHttpErrors: false, timeout: 15_000 })

/** The detail of an error answer (RFC 9457 problem JSON from huma), or its status text. */
async function problemDetail(response: Response): Promise<string> {
  try {
    const problem = (await response.json()) as { detail?: string; title?: string }
    return problem.detail ?? problem.title ?? response.statusText
  } catch {
    return response.statusText
  }
}

/** Sends one entry and says what became of it; a thrown network error or timeout is a retry. */
export async function sendEntry(entry: OutboxEntry): Promise<SendResult> {
  let response: Response
  try {
    response = await sender(entry.path, {
      method: entry.method,
      json: entry.body,
    })
  } catch {
    return { kind: 'retry' }
  }
  if (response.ok) {
    const body: unknown =
      response.status === 204 ? undefined : await response.json().catch(() => undefined)
    return { kind: 'ok', body }
  }
  if (response.status === 401) return { kind: 'auth' }
  if (response.status === 429 || response.status >= 500) return { kind: 'retry' }
  return { kind: 'refused', status: response.status, detail: await problemDetail(response) }
}

/** Provided at startup: the signed-in user's id and what to refresh after a sync. */
const hooks: {
  currentUser: () => string | null
  onChange: () => void
  onSent: (entry: OutboxEntry) => void
  onAnswered: (entry: OutboxEntry, body: unknown) => void
} = { currentUser: () => null, onChange: () => {}, onSent: () => {}, onAnswered: () => {} }

export function configureOutbox(config: Partial<typeof hooks>) {
  Object.assign(hooks, config)
}

const store = typeof indexedDB === 'undefined' ? memoryStore() : indexedDbStore()

/** What the UI shows of the outbox; a new object only when it changes. */
export interface OutboxSnapshot {
  entries: readonly OutboxEntry[]
  /** A flush stopped on a 401: the entries wait for the user to sign in again. */
  needsSignIn: boolean
}

let snapshot: OutboxSnapshot = { entries: [], needsSignIn: false }
const listeners = new Set<() => void>()

/** One tab flushes at a time; without the Locks API, each flush goes ahead. */
const exclusive = (run: () => Promise<void>): Promise<void> =>
  typeof navigator !== 'undefined' && 'locks' in navigator
    ? navigator.locks.request('gojuggle-outbox', run)
    : run()

const outbox = createOutbox({
  store,
  exclusive,
  send: sendEntry,
  currentUser: () => hooks.currentUser(),
  onChange: () => {
    hooks.onChange()
    void refreshSnapshot()
  },
  onSent: (entry) => hooks.onSent(entry),
  onAnswered: (entry, body) => hooks.onAnswered(entry, body),
})

async function refreshSnapshot() {
  snapshot = { entries: await outbox.list(), needsSignIn: outbox.needsSignIn() }
  listeners.forEach((listener) => listener())
}

/** The entries now in the outbox, for `useSyncExternalStore`: a new array only when they change. */
export const outboxSnapshot = () => snapshot
export const subscribeOutbox = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
void refreshSnapshot()

/** Asks the browser not to evict the outbox's IndexedDB under storage pressure. */
const keepStorage = () => {
  void navigator.storage?.persist?.()
}

export const practiceOutbox = {
  ...outbox,
  async enqueue(entry: Parameters<typeof outbox.enqueue>[0]) {
    keepStorage()
    return outbox.enqueue(entry)
  },
  async submit(entry: Parameters<typeof outbox.submit>[0]) {
    keepStorage()
    return outbox.submit(entry)
  },

  currentUser: () => hooks.currentUser(),
}

const BACKOFF_START_MS = 5_000
const BACKOFF_MAX_MS = 300_000

/**
 * Flushes when the page comes back online or visible, and on a backoff timer
 * (5 s, doubling to 5 min) while anything is left to send. Returns a stop function.
 */
export function startOutboxFlusher(): () => void {
  let timer: number | undefined
  let delay = BACKOFF_START_MS
  const run = async () => {
    window.clearTimeout(timer)
    await outbox.flush()
    const left = (await outbox.list()).filter(
      (e) => e.state === 'pending' && e.userId === hooks.currentUser(),
    )
    if (left.length > 0 && !outbox.needsSignIn()) {
      timer = window.setTimeout(() => void run(), delay)
      delay = Math.min(delay * 2, BACKOFF_MAX_MS)
    } else {
      delay = BACKOFF_START_MS
    }
  }
  const onVisible = () => {
    if (document.visibilityState === 'visible') void run()
  }
  const onOnline = () => {
    delay = BACKOFF_START_MS
    void run()
  }
  window.addEventListener('online', onOnline)
  document.addEventListener('visibilitychange', onVisible)
  void run()
  return () => {
    window.clearTimeout(timer)
    window.removeEventListener('online', onOnline)
    document.removeEventListener('visibilitychange', onVisible)
  }
}
