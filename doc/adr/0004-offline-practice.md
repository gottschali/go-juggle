# ADR 0004: Offline practice sessions

- Status: proposed
- Date: 2026-10-26
- Issues: #134 (start a session offline and sync later)

## Context

Practice happens where the connection is worst: a gym basement, a park, a
convention hall. The siteswap tools already work there (the service worker
precaches every chunk, the WASM module is cached on first use), but the
practice log does not: starting a session, logging a run and ending the session
are each an API call, and the UI only shows what the server returned.

Part of the groundwork is in place:

- Primary keys are UUIDv7s minted by the client (`apps/web/src/lib/uuid.ts`),
  so a row made offline has its final id before the server sees it.
- Session and log times are client-supplied (`started_at`, `performed_at`,
  `ended_at`, the pause `at`; migration 5's comments), so a write replayed an
  hour later still records when it happened.
- `GradeSession` is idempotent (docs/adr/0002), so a retried end grades nothing
  twice.

The rest is not. Experiments (below) found:

1. **A replayed create is a 409.** `POST /practice-sessions` and
   `POST /practice-logs` with an id the server already has fail on the primary
   key (`23505`, mapped to 409 by `dbConstraintStatus`). A request that reached
   the server but whose response was lost cannot be retried safely, and the 409
   looks the same as a real conflict (two summaries for one key; pausing an
   ended session).
2. **Several writes read the clock inside `mutationFn`.** `LogPracticeForm`
   calls `uuidv7()` and `new Date()` when the request is sent, and
   `SessionControls` stamps pause/resume/end with `new Date()` too. Queued and
   sent later, those would carry a fresh id and the replay time, not the time
   of the throw.
3. **The practice UI disappears offline.** `ActiveSessionProvider` shows a
   session only when `useCurrentUser()` has data. Offline after a reload,
   `/auth/me` fails, so there is no user, no session and no log form. Nothing
   in the query cache survives a reload.
4. **Order matters, and the server enforces it.** A log for a session the
   server has not seen is a 404; an end that arrives before its session's logs
   grades without them, and `GradeSession` skips a trick already graded from
   that session, so the late logs are never graded.

### Experiments

Run against a scratch server on the dev database, and in a throwaway vitest
suite against `@tanstack/react-query` 5.104; neither is committed.

| Replayed write | Response | What the queue should do |
| --- | --- | --- |
| Session create, same id again | 409 `practice_session_pkey` | treat as done (needs a server change, see below) |
| Log create, same id again | 409 `practice_log_pkey` | treat as done (same) |
| Pause/resume twice | 200, no change | done |
| End twice, same `endedAt` | 200 | done |
| End twice, different `endedAt` | 200, **second time overwrites the first** | see "Conflicts" |
| Log into a session that has ended | 200, accepted, not graded | done; see "Conflicts" |
| Pause a session that has ended | 409 `practice session has already ended` | drop as obsolete |
| Log for a session the server never got | 404 | hold until the session's create resolves |
| Log for a trick deleted meanwhile | 404 | park, ask the user |
| End more than 24 h after the start | 422 | park, ask for the end time |
| Any write with an expired cookie | 401 | stop, ask to sign in, keep the queue |

`INSERT ... ON CONFLICT (id) DO NOTHING RETURNING *` on `practice_log` returns
no row on a replay and does not trip `practice_log_guard` (it excludes
`id = NEW.id`), so idempotent creates need no trigger change.

TanStack Query's paused mutations, as a queue:

- Without a `scope`, paused mutations **resume in parallel**: with the session
  create slowest, the end and the log reached the "server" before the session.
  With `scope: { id }` they run one at a time, in order.
- `dehydrate` → JSON → `hydrate` in a fresh client restores them (746 bytes for
  three writes) and they replay in order, provided `setMutationDefaults` has
  registered each `mutationFn` before the restore.
- A write that fails for good **does not stop the rest of its scope**: with the
  log failing, the session's end still ran.
- A network error while `onlineManager` says offline pauses the mutation and it
  resumes later. But "offline" is `navigator.onLine`: on a connection that is up
  but going nowhere (gym wifi with a captive portal), a mutation retries its
  three times and ends in `error`, not paused.

## Decisions (proposed)

### One write path, online or not: an outbox

Every practice-session write goes into an **outbox** in IndexedDB first and is
sent from there, whether the app is online or not. One code path means the
flaky-connection case (the common one) is the same as the offline one, and the
online case keeps being tested every day.

An entry is the request, frozen when the user acted:

```ts
interface OutboxEntry {
  seq: number            // IndexedDB autoIncrement key: the replay order
  userId: string         // whose write it is; never sent as anyone else
  group: string          // the session id it belongs to (a sessionless log: its own id)
  op: 'session.create' | 'session.end' | 'session.pause' | 'session.resume'
    | 'session.update' | 'log.create' | 'log.update' | 'log.delete'
  path: string           // e.g. practice-sessions/<id>/end
  method: 'POST' | 'PATCH' | 'DELETE'
  body?: unknown         // with ids and times already in it
  state: 'pending' | 'parked'
  error?: { status: number; detail: string }
}
```

A single flusher sends entries in `seq` order. It runs on enqueue, on the
`online` event, when the page becomes visible, and on a backoff timer (5 s
doubling to 5 min) while anything is pending. `navigator.locks` keeps one tab
flushing at a time. Each response is classified:

| Response | Entry |
| --- | --- |
| 2xx | removed; the cache is refreshed from the body |
| network error, timeout, 5xx, 429 | kept; flushing stops until the next trigger |
| 401 | kept; flushing stops until the same user signs in again |
| 409 "already ended" on pause/resume | removed (obsolete) |
| other 4xx | **parked** with the error; later entries in the same `group` wait behind it, other groups go on |

Parking per group rather than stopping everything: a log for a deleted trick
should not hold up a different session's sync, but a session whose create was
refused must not have its logs sent into a 404.

The writes in v1 are the ones a running session makes: start (a fresh session,
not a plan), log, correct or delete a log, pause, resume, end, the note and the
location, and the inactivity auto-end in `ActiveSessionProvider`. Everything
else (plans, goals, snoozes, constraints, the trick library) stays online-only
and says so when offline.

Background Sync (sending the outbox from the service worker with the app
closed) is Chromium-only; it can come later on top of the same store.

### The server makes creates idempotent

The client mints the ids, so the id is the idempotency key; no
`Idempotency-Key` header is needed.

- `CreatePracticeSession` and `CreateLog` become
  `INSERT ... ON CONFLICT (id) DO NOTHING RETURNING *`. With no row returned,
  the handler reads the stored row: the same owner's is answered **200 with the
  stored row**, as if just created; another user's id is a 409 as today, and
  says nothing about that row.
- The stored row wins over the replayed body. A replay is the same request
  sent again; a client that changed its mind sends an update.
- No change for pause, resume or deleting a log: they are already idempotent.

### Conflicts: the first end wins

Two devices can touch one session: started on the laptop, logged on the phone
offline, ended on the laptop meanwhile.

- **End.** Today a second end overwrites the first. Proposed: ending a session
  that has already ended at a *different* time returns 200 with the stored
  session unchanged, and the client shows the stored end. The device that
  ended it was there when it ended; a queued end from the other device is
  stale. Moving the end on purpose is what `PATCH .../times` is for.
- **Logs after the end.** Accepted as today: the throws happened and belong to
  the session. Proposed: the log handler calls `GradeSession` again when the
  session is already `done`, so a trick only the late log practised is graded.
  A trick graded already is skipped, as now.
- **Trick deleted meanwhile** (404): parked; the user can discard the log.
  Re-pointing it at another trick is left out of v1.
- **Session deleted meanwhile** (404 for its logs and end): parked as one group,
  discarded together.
- **More than 24 h** (an offline session nobody ended): the auto-end runs
  offline too, into the outbox, so this should be rare; a 422 parks the end and
  the sync panel asks when the session ended.

### Reads: merge pending writes into what the server said

The UI reads `server data ⊕ outbox`. The hooks that show the running session and
its logs (`practiceQueries.sessions`, `sessionLogs`) are wrapped so that a
pending `session.create` adds a session, `log.create` adds a log, `log.delete`
hides one, `session.end` sets `endedAt`, and so on: one pure function,
`applyOutbox(serverData, entries)`, unit-tested on its own. A refetch can then
never make a pending write vanish, which plain optimistic `setQueryData` can.

A small set of queries is persisted to IndexedDB with
`@tanstack/react-query-persist-client` (an async persister on `idb-keyval`),
chosen by key with `shouldDehydrateQuery`:

- `authQueries.me()`: offline, the last signed-in user stands in, so the
  practice UI shows. The outbox's `userId` must match it to flush.
- `practiceQueries.sessions()` and the running session's `sessionLogs`.
- What the trick picker reads: `trickQueries.leastRecent(ALL_TRICKS_LIMIT)` and
  `tagQueries.assignments()`. Their order is stale offline, which is fine.
- The trick library, so it can be searched offline: `trickQueries.list()`,
  `trickQueries.readable()` and `tagQueries.list()`.
- Whole-collection reads the offline screens show: `listQueries.list()`,
  `settingsQueries.current()`, the criteria, plans and goals lists and
  `statsQueries.summary()`.
- A trick's page (detail, note, links, references, lists, stats) and a list's
  page (detail, entries), for the 1000 tricks and 200 lists fetched most recently;
  older ones are dropped from the cache, unless a screen shows them.

Writes outside the practice outbox (editing or adding a trick, tags, lists) are
not kept for later: they need the server, and offline they fail at once with
"No connection to the server" (the mutation default is `networkMode: 'always'`,
not TanStack's pause-until-online, which showed a spinner and lost the write on
reload). Queuing them would need conflict handling (names, merges, server-side
siteswap canonicalisation) that practice logs do not.

Stats, goals, suggestions and review are not persisted; offline they show their
last in-memory value, or an "available when back online" note.
`buster` is the app version, `maxAge` a guest session cookie's life unused (a year). Logging out
clears the persisted cache.

Storage can be evicted: Safari drops a site's IndexedDB after seven days without
a visit unless it is installed to the home screen. The app calls
`navigator.storage.persist()` when the outbox first holds an entry.

### The UI says what has not synced

- A sync indicator in the header, beside the active session indicator: nothing
  when everything is synced; "offline" with the number of pending writes;
  a warning when something is parked. It opens a panel listing the parked
  writes with **Retry** and **Discard** (a session's group discards together),
  and "Sign in to sync" after a 401.
- A pending log row and session carry a small "not synced yet" icon; a parked
  one a warning icon.
- Logging out with entries in the outbox asks first: they belong to this user
  and are kept for when they sign back in, or discarded.
- New icons go into `icons.ts` (`OfflineIcon`, `PendingSyncIcon`,
  `SyncFailedIcon`), new colors into `colors.ts`.

## Alternatives considered

- **TanStack Query's paused mutations as the queue**, persisted with the query
  client. Least code, but the experiments show what would have to be added:
  a scope for ordering, a failure that holds back its dependants, staying
  queued on a connection that is up but useless, a `mutationFn` registered for
  every key before the restore, and a queue the UI can list and edit. That is
  most of an outbox, built on internals.
- **A sync endpoint taking a whole session at once** (session, logs, pauses,
  end, in one transaction). Atomic, and grading after all logs falls out. But
  it covers only a session made entirely offline, not a connection that drops
  mid-session, and it duplicates every write's validation in a second handler.
  The outbox could still batch into such an endpoint later.
- **A sync engine** (Replicache, PowerSync, ElectricSQL). Built for this, but it
  replaces the API and the access rules in `internal/service` for one feature.

## Consequences

- Practice works with no connection: a session started, logged and ended
  offline, and reloaded offline in between, syncs in order when the connection
  comes back.
- Every practice write is asynchronous in the UI, also online: a form succeeds
  when the entry is stored, and a server refusal shows up as a parked entry,
  not a form error. Validation that can run on the client (a positive number, a
  time in the past) moves there so refusals stay rare.
- The server gains idempotent creates and a first-end-wins rule, both covered by
  `make test-db`.
- New dependencies: `@tanstack/react-query-persist-client`,
  `@tanstack/query-async-storage-persister`, `idb-keyval` (a few KB, inside the
  first-load budget to be checked with `check-bundle-size`).

## Plan

Each step is its own PR and leaves the app working:

1. **Server:** idempotent creates, first end wins, regrade on a late log;
   tests in `internal/service` and `internal/web`.
2. **Outbox:** the IndexedDB store, the flusher and its classification, unit
   tests with `fake-indexeddb`; route the session's writes through it with ids
   and times taken at the user's action. Online behaviour unchanged.
3. **Offline reads:** `applyOutbox`, the persisted queries, `useCurrentUser`
   offline, the auto-end through the outbox.
4. **UI:** the sync indicator and panel, the per-row markers, the logout guard;
   stories for each state; changelog entry.
5. **E2E:** Playwright with `context.setOffline(true)`: start, log, reload
   offline, end, go online, check the server's rows (`make e2e-db`).

## Open questions

- First end wins, or keep last end wins (today's behaviour)?
- Should starting a **planned** session (`POST /practice-plans/{id}/start`)
  work offline in v1? It needs the plan persisted too.
- A log for a deleted trick: is discarding enough, or should the panel offer
  to re-point it at another trick?
- Keep a logged-out user's outbox for when they sign back in, or always discard
  on logout (a shared device)?
