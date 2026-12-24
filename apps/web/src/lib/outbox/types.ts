/** What a queued write does, which decides how the cache shows it before it is synced. */
export type OutboxOp =
  | 'session.create'
  | 'session.end'
  | 'session.pause'
  | 'session.resume'
  | 'session.update'
  | 'log.create'
  | 'log.update'
  | 'log.delete'
  | 'pyramid.save'

/**
 * A practice write, frozen when the user acted: ids and times are in the
 * body already, so sending it an hour later records when it happened.
 */
export interface OutboxEntry {
  /** The replay order: the store assigns it, increasing. */
  seq: number
  /** Whose write it is. It is never sent as anyone else. */
  userId: string
  /** The session it belongs to; a sessionless log is its own group. */
  group: string
  op: OutboxOp
  /** Relative to the API base, e.g. `practice-sessions/<id>/end`. */
  path: string
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  body?: unknown
  state: 'pending' | 'parked'
  error?: { status: number; detail: string }
  /** When the user acted. */
  createdAt: string
}

export type NewOutboxEntry = Omit<OutboxEntry, 'seq' | 'state' | 'error' | 'createdAt'>

/** Where entries are kept. IndexedDB in the app, memory in tests. */
export interface OutboxStore {
  /** Stores an entry as pending and returns it with its seq. */
  add(entry: Omit<OutboxEntry, 'seq'>): Promise<OutboxEntry>
  /** Every entry, by seq. */
  all(): Promise<OutboxEntry[]>
  put(entry: OutboxEntry): Promise<void>
  remove(seq: number): Promise<void>
}

/** The outcome of sending one entry. */
export type SendResult =
  | { kind: 'ok'; body: unknown }
  | { kind: 'retry' }
  | { kind: 'auth' }
  | { kind: 'refused'; status: number; detail: string }
