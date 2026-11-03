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
} = { currentUser: () => null, onChange: () => {}, onSent: () => {} }

export function configureOutbox(config: Partial<typeof hooks>) {
  Object.assign(hooks, config)
}

const store = typeof indexedDB === 'undefined' ? memoryStore() : indexedDbStore()

let snapshot: readonly OutboxEntry[] = []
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
})

async function refreshSnapshot() {
  snapshot = await outbox.list()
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

export const practiceOutbox = {
  ...outbox,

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
