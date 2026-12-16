import type { NewOutboxEntry, OutboxEntry, OutboxStore, SendResult } from './types'
import i18next from 'i18next'

export interface OutboxOptions {
  store: OutboxStore
  /** Sends one entry; never throws, classifies the response instead. */
  send: (entry: OutboxEntry) => Promise<SendResult>
  /** The signed-in user (or guest); entries of anyone else wait. */
  currentUser: () => string | null
  /** Called after entries are added, sent, parked or discarded. */
  onChange?: () => void
  /** Called with the server's answer to every entry that went through, before it leaves the outbox. */
  onAnswered?: (entry: OutboxEntry, body: unknown) => void
  /** Called with the body the server answered, for an entry sent later than the user's action (not one `submit` waited on). */
  onSent?: (entry: OutboxEntry, body: unknown) => void
  /** Runs a flush alone, across tabs (the Web Locks API). Defaults to running it at once. */
  exclusive?: (run: () => Promise<void>) => Promise<void>
  now?: () => Date
}

/** A write the server refused in the attempt made right after the user acted. */
export class RefusedError extends Error {
  readonly status: number
  constructor(status: number, detail: string) {
    super(detail)
    this.name = i18next.t('ui.refusederror', 'RefusedError')
    this.status = status
  }
}

/** The result of `submit`: what the server said, or that the write is queued for later. */
export type Submitted = { sent: true; body: unknown } | { sent: false }

/**
 * Every practice write goes into the outbox first and is sent from there,
 * in seq order, whether online or not (ADR 0004). A write the server
 * refuses parks its group: later entries of the same session wait behind
 * it, other groups go on. Flushing stops at a network error or a 401.
 */
export function createOutbox(options: OutboxOptions) {
  const {
    store,
    send,
    currentUser,
    onChange,
    onSent,
    onAnswered,
    exclusive,
    now = () => new Date(),
  } = options
  let flushing: Promise<void> | null = null
  let again = false
  /** The result of the entries sent in the current flush, for `submit`. */
  const sentBodies = new Map<number, unknown>()
  const refused = new Map<number, RefusedError>()
  /** Entries a `submit` is waiting on: its caller refreshes what they change. */
  const waiting = new Set<number>()
  /** Set when a flush stopped on 401: entries wait until the user changes or signs in again. */
  let authStopped = false

  const changed = () => onChange?.()

  async function runOnce(): Promise<void> {
    if (currentUser() === null) {
      // Nobody is signed in: a sign-in that had expired is not pending for the next user.
      if (authStopped) {
        authStopped = false
        changed()
      }
      return
    }
    const entries = await store.all()
    const blocked = new Set<string>()
    for (const entry of entries) {
      if (entry.state === 'parked') blocked.add(entry.group)
    }
    for (const entry of entries) {
      // Read again each time: the user can change while a flush is under way.
      if (entry.userId !== currentUser() || entry.state !== 'pending' || blocked.has(entry.group))
        continue
      const result = await send(entry)
      if (result.kind === 'ok') {
        if (waiting.has(entry.seq)) sentBodies.set(entry.seq, result.body)
        // Before the entry goes: the cache must hold the write by then, or
        // the screen would lose it until the next refetch.
        onAnswered?.(entry, result.body)
        await store.remove(entry.seq)
        if (!waiting.has(entry.seq)) onSent?.(entry, result.body)
        changed()
      } else if (result.kind === 'refused') {
        const obsolete =
          ((entry.op === 'session.pause' || entry.op === 'session.resume') &&
            result.status === 409 &&
            /already ended/i.test(result.detail)) ||
          // Deleting what is gone is done.
          (entry.op === 'log.delete' && result.status === 404)
        if (obsolete) {
          await store.remove(entry.seq)
        } else {
          await store.put({
            ...entry,
            state: 'parked',
            error: { status: result.status, detail: result.detail },
          })
          if (waiting.has(entry.seq)) {
            refused.set(entry.seq, new RefusedError(result.status, result.detail))
          }
          blocked.add(entry.group)
        }
        changed()
      } else {
        const wasStopped = authStopped
        authStopped = result.kind === 'auth'
        if (authStopped !== wasStopped) changed()
        return
      }
    }
    if (authStopped) {
      authStopped = false
      changed()
    }
  }

  /** Sends what can be sent. Calls overlap safely: a second call runs after the first. */
  function flush(): Promise<void> {
    if (flushing) {
      again = true
      return flushing
    }
    flushing = (async () => {
      try {
        do {
          again = false
          await (exclusive ? exclusive(runOnce) : runOnce())
        } while (again)
      } finally {
        flushing = null
      }
    })()
    return flushing
  }

  return {
    flush,

    /** Stores a write and tries to send it at once. */
    async enqueue(entry: NewOutboxEntry): Promise<OutboxEntry> {
      const stored = await store.add({
        ...entry,
        state: 'pending',
        createdAt: now().toISOString(),
      })
      changed()
      return stored
    },

    /**
     * Enqueues a write and waits for the first attempt to send it. Online,
     * that gives the server's answer. Offline it is `{ sent: false }`: the
     * write is stored and goes out later. A refusal from the server in that
     * first attempt is the user's own mistake to fix, so the entry is dropped
     * and the error thrown, as a plain request would have.
     */
    async submit(entry: NewOutboxEntry): Promise<Submitted> {
      const stored = await this.enqueue(entry)
      waiting.add(stored.seq)
      await flush()
      waiting.delete(stored.seq)
      const error = refused.get(stored.seq)
      if (error) {
        refused.delete(stored.seq)
        await store.remove(stored.seq)
        changed()
        throw error
      }
      if (sentBodies.has(stored.seq)) {
        const body = sentBodies.get(stored.seq)
        sentBodies.delete(stored.seq)
        return { sent: true, body }
      }
      return { sent: false }
    },

    /** Every entry, to show and to merge into what the server said. */
    list: () => store.all(),

    /** Tries a parked entry again, with the entries of its group behind it. */
    async retry(seq: number): Promise<void> {
      const entry = (await store.all()).find((e) => e.seq === seq)
      if (!entry) return
      await store.put({ ...entry, state: 'pending', error: undefined })
      changed()
      await flush()
    },

    /** Drops a parked entry; with `group`, its whole group, as a session's writes belong together. */
    async discard(seq: number, wholeGroup = true): Promise<void> {
      const all = await store.all()
      const entry = all.find((e) => e.seq === seq)
      if (!entry) return
      for (const e of all) {
        if (e.seq === seq || (wholeGroup && e.group === entry.group && e.userId === entry.userId)) {
          await store.remove(e.seq)
        }
      }
      changed()
    },

    /** Hands a user's entries to another: a guest that logged into an account, whose practice moved there. */
    async reassignUser(from: string, to: string): Promise<void> {
      for (const e of await store.all()) {
        if (e.userId === from) await store.put({ ...e, userId: to })
      }
      changed()
      await flush()
    },

    /** Drops every entry of a user (logging out without keeping them). */
    async discardUser(userId: string): Promise<void> {
      for (const e of await store.all()) if (e.userId === userId) await store.remove(e.seq)
      changed()
    },

    /** True once a flush stopped on a 401, until the user signs in again. */
    needsSignIn: () => authStopped,
  }
}

export type Outbox = ReturnType<typeof createOutbox>
