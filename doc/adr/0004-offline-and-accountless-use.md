# ADR 0004: Offline practice, and using the app without an account

- Status: accepted (decision 1 on 2026-10-26, the rest and the open questions on 2026-11-03)
- Date: 2026-10-26
- Issues: #134 (start a session offline and sync later), #245 (the practice log
  and trick library without an account, local-only until sync)

## Context

Two requests that need the same machinery:

- **#134, offline.** Practice happens where the connection is worst: a gym
  basement, a park, a convention hall. The siteswap tools already work there
  (the service worker precaches every chunk, the WASM module is cached on first
  use), but the practice log does not: starting a session, logging a run and
  ending the session are each an API call, and the UI shows only what the
  server returned.
- **#245, no account.** The trick library and the practice log sit behind
  `RequireSession`. A signed-out visitor sees example data (#157) but cannot
  try anything, and asking for an account before the first logged catch loses
  most new users. An account should only be needed to keep the data safe and
  use it on another device.

Both need writes that are accepted before a server has stored them, a "not
saved anywhere else yet" state in the UI, and a way to hand what was written
locally to an account later.

Part of the groundwork is in place:

- Primary keys are UUIDv7s minted by the client (`apps/web/src/lib/uuid.ts`),
  so a row made offline has its final id before the server sees it.
- Session and log times are client-supplied (`started_at`, `performed_at`,
  `ended_at`, the pause `at`; migration 5's comments), so a write replayed an
  hour later still records when it happened.
- `GradeSession` is idempotent (docs/adr/0002), so a retried end grades nothing
  twice.

The rest is not, and some of what ADR 0001 assumes does not hold yet:

1. **A replayed create is a 409.** ADR 0001 says client ids mean "a create can
   be retried safely", but `POST /practice-sessions` and `POST /practice-logs`
   with an id the server already has fail on the primary key (`23505`, mapped
   to 409 by `dbConstraintStatus`). A request that reached the server but whose
   response was lost cannot be retried, and the 409 looks the same as a real
   conflict (two summaries for one key; pausing an ended session).
2. **Several writes read the clock inside `mutationFn`.** `LogPracticeForm`
   calls `uuidv7()` and `new Date()` when the request is sent, and
   `SessionControls` stamps pause/resume/end with `new Date()` too. Queued and
   sent later, those would carry a fresh id and the time of the replay rather
   than the time of the throw.
3. **The practice UI disappears offline.** `ActiveSessionProvider` shows a
   session only when `useCurrentUser()` has data. Offline after a reload,
   `/auth/me` fails, so there is no user, no session and no log form. Nothing
   in the query cache survives a reload.
4. **Order matters, and the server enforces it.** A log for a session the
   server has not seen is a 404. An end that arrives before its session's logs
   grades without them, and `GradeSession` skips a trick already graded from
   that session, so the late logs are never graded.
5. **Built-in rows have random ids per deployment** (`builtin.NewUUID`). A
   visitor's log on a Library of Juggling trick refers to that deployment's id
   for the trick. Any copy of the built-in data made elsewhere (another
   database, the device) has different ids.
6. **Most of what the library and practice pages show is computed on the
   server**, in SQL and in `internal/service`: trick stats and pattern stats,
   goal progress, the review schedule, rates, the least-recently-practised
   order with snoozes and training constraints, the activity calendar,
   siteswap lookups (`same-pattern`, `for-siteswap`). About 110 endpoints serve
   the two pages and what hangs off them.

### Experiments

None of the experiment code is committed. It ran against a scratch server on
the dev database, in a throwaway vitest suite against `@tanstack/react-query`
5.104, and against PGlite 0.5.12 (Postgres compiled to WASM).

**Replaying writes against the API:**

| Replayed write | Response | What a queue should do |
| --- | --- | --- |
| Session create, same id again | 409 `practice_session_pkey` | treat as done (needs a server change) |
| Log create, same id again | 409 `practice_log_pkey` | treat as done (same) |
| Pause/resume twice | 200, no change | done |
| End twice, same `endedAt` | 200 | done |
| End twice, different `endedAt` | 200, **the second overwrites the first** | see "Conflicts" |
| Log into a session that has ended | 200, accepted, not graded | done; see "Conflicts" |
| Pause a session that has ended | 409 `practice session has already ended` | drop as obsolete |
| Log for a session the server never got | 404 | hold until the session's create resolves |
| Log for a trick deleted meanwhile | 404 | park, ask the user |
| End more than 24 h after the start | 422 | park, ask for the end time |
| Any write with an expired cookie | 401 | stop, ask to sign in, keep the queue |

`INSERT ... ON CONFLICT (id) DO NOTHING RETURNING *` on `practice_log` returns
no row on a replay and does not trip `practice_log_guard`, which excludes
`id = NEW.id`. Idempotent creates need no trigger change.

**TanStack Query's paused mutations as the queue:**

- Without a `scope`, paused mutations **resume in parallel**. With the session
  create slowest, the end and the log reached the "server" before the session.
  With `scope: { id }` they run one at a time, in order.
- `dehydrate` → JSON → `hydrate` in a fresh client restores them (746 bytes for
  three writes), and they replay in order, provided `setMutationDefaults` has
  registered each `mutationFn` before the restore.
- A write that fails for good **does not stop the rest of its scope**. With the
  log failing, the session's end still ran.
- A network error while `onlineManager` says offline pauses the mutation, and
  it resumes later. But "offline" means `navigator.onLine`. On a connection
  that is up but going nowhere (gym wifi behind a captive portal), a mutation
  retries three times and ends in `error`, not paused.

**The server's own code on a database in the browser (PGlite):**

- All 31 migrations apply to PGlite with its `citext` extension loaded, in
  0.6 s, triggers and enums included.
- The real server ran against PGlite over `pglite-socket`. goose migrated it,
  `builtin.Seed` loaded the Library of Juggling (174 tricks, 523 links), and
  every library and practice endpoint tried answered correctly, most in 25 to
  55 ms.
- The **Postgres-backed Go test suite passes on PGlite**: `internal/db`,
  `internal/service` and `internal/web`, 204 top-level tests, none skipped
  (`pool_max_conns=1`, `default_query_exec_mode=cache_describe`). PGlite is a
  single Postgres session, so session state is shared by every "connection".
  pgx's default named-statement cache collides across pools, and the `exec`
  and simple-protocol modes send `[]byte` as `bytea`, which a `json` column
  refuses. `cache_describe` avoids both. In the browser there would be exactly
  one connection.
- **No server at all:** a prototype compiled `web.SetupRoutes` to `js/wasm`. A
  `net.Conn` hands each Postgres protocol message to PGlite's
  `execProtocolRaw` (about 120 lines, after `pglite-socket`), and a JS function
  serves requests through `router.ServeHTTP`. It ran in Node with PGlite in the
  same process: register, create a trick, a list, a goal, a session with three
  logs, end it, then goals, stats, rate, least-recent, summary, readable tricks,
  lists and same-pattern. Every call was correct, in 10 to 100 ms
  (`least-recent` 12 ms on average over 50 calls).
- The costs: the API module is 52 MB (10.2 MB gzipped), and PGlite adds 5.4 MB
  gzipped (today's `siteswap.wasm` is 7.0 MB, 2.0 MB gzipped). A first start
  took 11.7 s: 4 s for PGlite's initdb, 1 s to migrate, 5.7 s for
  `builtin.Seed`'s 12,820 protocol messages. An empty database with the
  built-in data is a 5.3 MB gzipped data directory, and PGlite starts from it
  in 1.1 to 1.7 s (3.3 s for a fresh initdb).

## Decisions

Decision 1 is accepted. The others are proposed until the open questions
below are settled.

### 1. A visitor's data lives in a guest account on the server

There are two designs for #245 that work:

- **A guest account (G).** The first write a visitor makes creates a user with
  no email and no password, signed in by the usual session cookie. Everything
  else is today's app.
- **A local backend (L).** The API's own Go handlers, compiled to WASM, run
  against PGlite in the browser and answer `/api/v1` for a visitor's data. The
  experiments above show it runs, unchanged, and passes the service tests.

| | Guest account (G) | Local backend (L) |
| --- | --- | --- |
| Download before the first log | nothing new | ~16 MB gzipped, once |
| First use | immediate | ~12 s cold start today; an estimated 2 s from a prebuilt data directory |
| Data leaves the device | yes, as for an account | no, until an account is made |
| Offline | through the #134 outbox | from the first visit on |
| Built-in and public data | as today | mirrored to the device with the server's ids (built-in ids are random per deployment) |
| Discover, follow, fork public lists | as today | needs the server, so mixed sources again |
| Making an account | add an email and a password to the same user; nothing moves | upload every row through a new import endpoint, with validation per table |
| Signing into an existing account with guest data | a server-side merge in one transaction | the same upload, into an account that has data |
| Several tabs | as today | one PGlite per origin: a leader worker and messaging |
| Server cost | guest rows, cleaned up after inactivity | none |
| Two engines in production | no | Postgres and PGlite, kept in step by every migration |

**Decided: G** (accepted 2026-10-26). It meets #245's goal (no sign-up before the first logged
catch, an account only to keep the data and sync it) at a fraction of the cost,
and with the #134 outbox it works offline after the first visit. L stays the
documented path, with its feasibility shown, if "the data never leaves the
device" becomes a requirement of its own. Its local backend could then also
become an offline replica for signed-in users.

What would make L the better choice: a privacy promise that practice data stays
on the device, or a use of the app with no server at all. The issue's "kept on
the device" is read as the means to the goal, not a goal of its own; revisit
this decision if that changes.

### 2. Guest accounts

- **Created on an explicit choice, not on a page view**, so a drive-by visitor or
  a crawler leaves no row. As built: the signed-out library and practice log
  keep their pitch, with a "Start without an account" button that calls
  `POST /auth/guest` and opens the real, empty page. (Opening those pages
  signed out and creating the guest on the first write would have each of their
  dozens of reads answer 401 for a visitor.) Guest creation is rate-limited per
  address, and server-wide.
- **The user row**: a migration adds `users.is_guest` and lets `email` be NULL
  for a guest only (`CHECK (is_guest OR email IS NOT NULL)`). The username is
  generated: three juggling words such as `Lazy-Tennis-Killerbunny`, with a
  number after them once the plain names drawn are taken, within
  `users_username_format`.
  `password_hash` is already nullable.
- **The cookie is the only key**, so a guest session slides: each use renews it
  for `GuestSessionTTL` (an account's slides too, for 30 days). Clearing site data loses a guest's
  data, exactly as it would lose data kept on the device; the UI says so.
- **Making an account** sets an email, a username and a password on the guest
  user (`POST /auth/upgrade`) and clears `is_guest`. Nothing moves, and the
  outbox, whose entries carry the user id, keeps draining.
- **Signing into an existing account** on a device whose guest has data asks:
  add this device's practice to the account (default), or discard it. Adding is
  a server-side merge in one transaction: owner columns move to the account,
  same-named tricks merge through the existing trick merge, and same-named lists
  get a suffix. Then the guest is deleted.
- **Account-only**: lists shared or public (a guest's lists are private),
  the public profile, news emails, feedback with a reply address. Discover,
  follow and fork work for a guest.
- **Cleanup**: a guest unused for a year is deleted, with
  `ON DELETE CASCADE` as for any user. The UI states the period.
- **The UI** shows a guest that the data is "only in this browser, not backed
  up": a quiet marker in the header beside the sync indicator, and a reminder
  after the 10th log and after a week, pointing at "Keep your practice: add an
  email".

### 3. One write path, online or not: an outbox

Every practice-session write goes into an **outbox** in IndexedDB first and is
sent from there, whether the app is online or not. One code path means the
flaky-connection case (the common one) is the same as the offline one, and the
online case keeps being tested every day. Guests and accounts use it alike.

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
`online` event, when the page becomes visible, and on a backoff timer (5 s,
doubling up to 5 min) while anything is pending. `navigator.locks` keeps one
tab flushing at a time. Each response is classified:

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

In v1 the outbox carries the writes a running session makes: start (a fresh
session, not a plan), log, correct or delete a log, pause, resume, end, the
note and the location, and the inactivity auto-end in `ActiveSessionProvider`.
Everything else (plans, goals, snoozes, constraints, the trick library) stays
online-only and says so when offline. A visitor's very first write needs a
connection, to create the guest. Queuing guest creation with a client-minted
user id can come later.

Background Sync (sending the outbox from the service worker with the app
closed) is Chromium-only; it can come later on top of the same store.

### 4. The server makes creates idempotent

The client mints the ids, so the id is the idempotency key, as ADR 0001
intended. No `Idempotency-Key` header is needed.

- `CreatePracticeSession` and `CreateLog` become
  `INSERT ... ON CONFLICT (id) DO NOTHING RETURNING *`. With no row returned,
  the handler reads the stored row: the same owner's is answered **200 with the
  stored row**, as if just created. Another user's id is a 409, as today, and
  says nothing about that row.
- The stored row wins over the replayed body. A replay is the same request sent
  again; a client that changed its mind sends an update.
- No change for pause, resume or deleting a log: they are already idempotent.

### 5. Conflicts: the first end wins

Two devices can touch one session: started on the laptop, logged on the phone
offline, ended on the laptop meanwhile.

- **End.** Today a second end overwrites the first. Proposed: ending a session
  that has already ended at a *different* time returns 200 with the stored
  session unchanged, and the client shows the stored end. The device that ended
  it was there when it ended; a queued end from the other device is stale.
  Moving the end on purpose is what `PATCH .../times` is for.
- **Logs after the end.** Accepted as today: the throws happened and belong to
  the session. Proposed: the log handler calls `GradeSession` again when the
  session is already `done`, so a trick only the late log practised is graded.
  A trick graded already is skipped, as now.
- **Trick deleted meanwhile** (404): parked; the user can discard the log.
  Re-pointing it at another trick is left out of v1.
- **Session deleted meanwhile** (404 for its logs and end): parked as one group,
  discarded together.
- **More than 24 h** (an offline session nobody ended): the auto-end runs
  offline too, into the outbox, so this should be rare. A 422 parks the end,
  and the sync panel asks when the session ended.

### 6. Reads: merge pending writes into what the server said

The UI reads `server data ⊕ outbox`. The hooks that show the running session
and its logs (`practiceQueries.sessions`, `sessionLogs`) are wrapped, so that a
pending `session.create` adds a session, `log.create` adds a log, `log.delete`
hides one, `session.end` sets `endedAt`, and so on. It is one pure function,
`applyOutbox(serverData, entries)`, unit-tested on its own. A refetch then can
never make a pending write vanish, which plain optimistic `setQueryData` can.

A small set of queries is persisted to IndexedDB with
`@tanstack/react-query-persist-client` (an async persister on `idb-keyval`),
chosen by key with `shouldDehydrateQuery`:

- `authQueries.me()`: offline, the last signed-in user or guest stands in, so
  the practice UI shows. The outbox's `userId` must match it to flush.
- `practiceQueries.sessions()` and the running session's `sessionLogs`.
- What the trick picker reads: `trickQueries.leastRecent(ALL_TRICKS_LIMIT)` and
  `tagQueries.assignments()`. Their order is stale offline, which is fine.

Stats, goals, suggestions and review are not persisted. Offline they show their
last in-memory value, or an "available when back online" note. `buster` is the
app version, and `maxAge` a guest session cookie's year unused. Logging out clears the
persisted cache.

Storage can be evicted: Safari drops a site's IndexedDB after seven days without
a visit unless the site is installed to the home screen. The app calls
`navigator.storage.persist()` when the outbox first holds an entry.

### 7. The UI says what is not saved elsewhere yet

- A sync indicator in the header, beside the active session indicator. It shows
  nothing when everything is synced, "offline" with the number of pending
  writes, and a warning when something is parked. It opens a panel listing the
  parked writes with **Retry** and **Discard** (a session's group discards
  together), and "Sign in to sync" after a 401.
- A pending log row and session carry a small "not synced yet" icon; a parked
  one a warning icon.
- For a guest, the "only in this browser" marker and reminders of decision 2.
- Logging out with entries in the outbox asks first. They belong to this user,
  and are kept for when they sign back in or discarded.
- New icons go into `icons.ts` (`OfflineIcon`, `PendingSyncIcon`,
  `SyncFailedIcon`, `GuestIcon`) and new colors into `colors.ts`.

## Alternatives considered

- **A local backend for visitors (L above).** Feasible and tested, and rejected
  for the cost table in decision 1. It is the path to take if keeping the data
  on the device becomes a requirement in itself.
- **Reimplementing the user's data layer in TypeScript over IndexedDB** for
  visitors. The pages would need stats, goal progress, reviews, rates and the
  constraint filters computed on the device. That is a second implementation of
  `internal/service`, drifting from the first with every change. L gets the
  same result by running the first implementation.
- **TanStack Query's paused mutations as the queue**, persisted with the query
  client. Least code, but the experiments show what would have to be added: a
  scope for ordering, a failure that holds back what depends on it, staying
  queued on a connection that is up but useless, a `mutationFn` registered for
  every key before the restore, and a queue the UI can list and edit. That is
  most of an outbox, built on internals.
- **A sync endpoint taking a whole session at once** (session, logs, pauses and
  end in one transaction). It is atomic, and grading after all logs falls out.
  But it covers only a session made entirely offline, not a connection that
  drops mid-session, and it duplicates every write's validation in a second
  handler. The outbox could still batch into such an endpoint later.
- **A sync engine** (Replicache, PowerSync, ElectricSQL). Built for this, but it
  replaces the API and the access rules in `internal/service`.

## Consequences

- A visitor uses the trick library and the practice log at once, and makes an
  account to keep what they did, without moving any data.
- Practice works with no connection after the first visit: a session started,
  logged and ended offline, and reloaded offline in between, syncs in order
  when the connection comes back.
- Every practice write is asynchronous in the UI, also online: a form succeeds
  when the entry is stored, and a server refusal shows up as a parked entry, not
  a form error. Validation that can run on the client (a positive number, a time
  in the past) moves there so refusals stay rare.
- The server gains guest users (a migration, two auth routes, a merge, a
  cleanup job), idempotent creates and a first-end-wins rule, all covered by
  `make test-db`.
- New dependencies: `@tanstack/react-query-persist-client`,
  `@tanstack/query-async-storage-persister`, `idb-keyval` (a few KB, to be
  checked against the first-load budget with `check-bundle-size`).

## Plan

Each step is its own PR and leaves the app working:

1. **Idempotent writes (#134):** idempotent creates, first end wins, regrade on
   a late log; tests in `internal/service` and `internal/web`.
2. **Outbox (#134):** the IndexedDB store, the flusher and its classification,
   unit tests with `fake-indexeddb`. Route the session's writes through it, with
   ids and times taken at the user's action. Online behaviour unchanged.
3. **Offline reads (#134):** `applyOutbox`, the persisted queries,
   `useCurrentUser` offline, the auto-end through the outbox.
4. **Sync UI (#134):** the sync indicator and panel, the per-row markers, the
   logout guard; stories for each state; changelog entry.
5. **E2E (#134):** Playwright with `context.setOffline(true)`: start, end offline,
   go online, check the server's rows (needs `DATABASE_URL`, as `make e2e` sets
   it). Reloading offline is not covered: the dev server it runs against has no
   service worker.
6. **Guests (#245):** the migration, `POST /auth/guest`, sliding guest
   sessions, `POST /auth/upgrade`, the account-only checks.
7. **Guest UI (#245):** the library and practice log without `RequireSession`,
   guest creation on the first write, the marker and reminders, "add an email";
   changelog entry.
8. **Merging into an account (#245):** the merge on sign-in, and the dialog
   that offers it.
9. **Cleanup (#245):** the job that deletes inactive guests, beside
   `runSessionCleanup`.

## Implementation notes

All nine steps are built (draft PR #325). Where the build differs from the text
above:

- **Guest creation is an explicit choice** (decision 2): the pitch's "Start
  without an account" button, not the first write.
- **Mutations of the outbox run offline** (`networkMode: 'always'` on those
  mutations only): TanStack otherwise pauses them and the outbox never sees them.
  Other mutations are unchanged and fail with a notification when offline.
- **The server's answer to a sent write goes into the cache before the entry
  leaves the outbox** (`onAnswered`), so going offline right after a write does
  not lose it from the screen until the next refetch.
- **A replayed create answers 201** with the stored row, not 200: the same
  handler serves both, and a queue treats any 2xx as done.
- **Upgrading a guest returns a new session token**, replacing the guest's, so a
  cookie seen while it was a guest does not become an account session.
- **Merging** (`POST /auth/merge-guest`): the rows move by every foreign key to
  `users`, found in the catalog, so a table added later is covered. A trick both
  sides have is renamed aside and folded in through `TrickService.Merge` after the
  move commits; one that fails to fold leaves two tricks. The account's settings,
  game records, "up next" plan and follows stay; the guest's are dropped.
- **Guests are rate limited** per address (20 an hour) and server-wide (500 an
  hour), in memory. This is not the general API rate limit of #161.
- **Not built:** queuing the guest creation itself (a visitor's first write needs
  a connection), Background Sync, starting a planned session offline.

## Resolved questions

Settled on 2026-11-03:

- **First end wins.** A later end of an ended session is ignored.
- **Starting a planned session offline is not in v1.** The button is disabled
  offline and says "Needs a connection" so it is clear why. Starting a fresh
  session works offline. A later option is to make plans available offline
  (persist the plan queries and add a `plan.start` outbox op).
- **A log for a deleted trick: discard only.** The sync panel says which log
  was refused and why, and the header indicator warns, so the user knows the
  data was not synced before discarding it. No re-pointing in v1.
- **Logout with unsent writes asks:** "Keep for next sign-in" (default) or
  "Discard". No dialog when the outbox is empty.
- **Guests are kept a year unused**, and the UI states it.
- **Nothing public for a guest:** sharing and publishing show "Add an email to
  share". Discover, follow and fork work.
