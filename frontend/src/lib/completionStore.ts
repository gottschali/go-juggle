// Persistence for "I can juggle this one" completion marks on the PLZ
// Siteswaps page. The interface is async so the localStorage implementation
// can later be swapped for a database-backed one without touching callers.

export interface CompletionStore {
  /** The ids (postal codes) currently marked as completed. */
  load(): Promise<Set<string>>
  setCompleted(id: string, done: boolean): Promise<void>
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

const STORAGE_KEY = 'go-juggle-plz-completed'

interface StoredPayload {
  v: 1
  ids: string[]
}

export class LocalStorageCompletionStore implements CompletionStore {
  private readonly storage: StorageLike
  private readonly key: string

  constructor(storage: StorageLike, key: string = STORAGE_KEY) {
    this.storage = storage
    this.key = key
  }

  load(): Promise<Set<string>> {
    return Promise.resolve(this.read())
  }

  setCompleted(id: string, done: boolean): Promise<void> {
    const ids = this.read()
    if (done) {
      ids.add(id)
    } else {
      ids.delete(id)
    }
    const payload: StoredPayload = { v: 1, ids: [...ids].sort() }
    this.storage.setItem(this.key, JSON.stringify(payload))
    return Promise.resolve()
  }

  /** Missing or corrupt data degrades to "nothing completed". */
  private read(): Set<string> {
    const raw = this.storage.getItem(this.key)
    if (!raw) return new Set()
    try {
      const payload = JSON.parse(raw) as Partial<StoredPayload>
      if (payload.v !== 1 || !Array.isArray(payload.ids)) return new Set()
      return new Set(payload.ids.filter((id) => typeof id === 'string'))
    } catch {
      return new Set()
    }
  }
}

/** The browser default; a factory so importing this module never touches window. */
export function createLocalStorageCompletionStore(): CompletionStore {
  return new LocalStorageCompletionStore(window.localStorage)
}
