# ADR 0001: Database foundation for tricks, lists, and practice logs

- Status: accepted
- Date: 2026-10-04
- Issues: #75 (DB foundation), #85 (schema), #87 (practice logs), #9 (lists)

## Context

Until now the app was stateless: every mini-app computed siteswaps in the browser
or on a stateless API. The trick library, practice log and lists need per-user
data that survives a device change, so the server gains a Postgres database,
accounts and sessions. This ADR records the decisions that shape that schema
and the API around it, so later changes can see why things are the way they are.

## Decisions

### Tooling

- **goose** migrations in `internal/db/migrations/`, embedded and applied at
  server start behind goose's Postgres advisory lock, so concurrent instances
  serialize instead of racing.
- **sqlc** (pgx/v5) generates `internal/db/gen/` from `internal/db/queries/`.
  `make sqlc-vet` runs local lint rules (for example, no WHERE-less
  UPDATE/DELETE); `make sqlc-check` fails CI on stale output.
- **Local Postgres** runs through `cmd/devdb` (podman or docker), which also
  creates the test database and seeds dev data (`internal/devseed`).
- **Migrations are edited in place** while nothing is deployed. Once a database
  holds data we care about, migrations become append-only.
  That point came on 2026-10-25: migrations are append-only now, a new one
  per schema change (see AGENTS.md).

### Identity and time

- **Client-generated UUIDv7 primary keys.** The client names what it creates, so
  a create can be retried safely and an offline client can reference a row
  before the server has seen it. v7 is time-ordered, so keys index well.
- **Client-supplied event times** where the time is a fact about the world
  (`performed_at` on a log, `started_at`/`ended_at` on a session). Audit columns
  (`created_at`, `updated_at`) are set by the server.

### Deletion

- **Users are hard-deleted with `ON DELETE CASCADE`.** "Delete my account" removes
  the data. There is no tombstone.
- **Domain rows are soft-deleted** (`deleted_at`, `deleted_by`). Every uniqueness
  rule is a *partial* unique index `WHERE deleted_at IS NULL`, so a deleted
  row's name or position is free to reuse.
- **Pure membership rows are hard-deleted** (`trick_tags`, `trick_links`,
  `trick_notes`). Their history isn't worth keeping.

### Accounts and sessions

- **Email and password** (`/auth/register`, `/auth/login`), bcrypt hashes in
  `users.password_hash`. Login returns the same 401 for an unknown email and a
  wrong password, so the endpoint can't be used to find accounts.
- **Opaque session tokens** in a `Secure`, `HttpOnly`, `SameSite=Lax` cookie,
  stored as sha256 hashes in `sessions`, so a database leak can't be replayed.
  Expired sessions are swept periodically. `Secure` can be turned off with
  `INSECURE_COOKIES` for local development over `http://localhost` only.
- **Dev-login has been removed.** `/auth/dev-login` (passwordless, gated on
  `DEV_LOGIN_ENABLED`) predated passwords and would log in as, or create, any
  account given only an email. `make seed` creates test users instead
  (`dev@example.com` / `devpassword123`, `test@example.com` /
  `testpassword123`), so the endpoint, its service method and the environment
  variable are gone: a login bypass guarded only by an environment variable is
  one deploy mistake away from being a total account takeover.

### Tricks

- A trick is a **name, a linked siteswap, or both**, never neither (CHECK).
  Siteswaps live in a global, ownerless catalog that many tricks reference.
- **Names are unique per owner**, not globally, so every user (and the system
  account) can have its own "Cascade".
- **Published metadata** on the trick (`description`, `difficulty` 1-10,
  `num_props`), `trick_links` (`source` or `media`, several of each) and
  `trick_references` (`prerequisite`, `variation`, `related`) belong to the
  owner.
- **Private notes** (`trick_notes`) hold a user's own note and difficulty rating
  for any trick they can read. They are kept apart from the published values, so
  a personal rating never overwrites the shared one.
- **Copying** ("Copy to my library") forks name, metadata and links into the
  user's library. References are not copied: they point at the original's
  neighbours, which the copier doesn't own.

### Lists

- `trick_lists` have a name, description, icon and **`visibility` (private or
  public)**. There is no unlisted tier: it would differ from public only by
  staying out of the index, which means nothing until lists can be shared by link.
- **Built-in lists are ordinary rows** owned by a seeded system account
  (`users.is_system`, no password) and marked public. Ownership already makes
  them read-only to everyone else, so they need no separate flag. The server
  loads them at startup (`internal/builtin`, after migrating; skipped while the
  embedded data's checksum in `builtin_seed` is unchanged), so production gets
  them too. They are the Library of Juggling (174 tricks with links and
  references, from `internal/builtin/data/libraryofjuggling.json`, regenerated by
  `scripts/gen-libraryofjuggling.py`) and a "3-ball siteswaps" list. Only
  factual metadata is committed: each trick links back to its
  libraryofjuggling.com page instead of copying the site's prose.

### Access rules

- **Read:** a user can read a trick they own, or any trick on a live list that is
  public or their own (`IsTrickReadable`). Per-user data hanging off a trick
  (notes, logs, goals, tags) follows the same rule, so a user can practise a
  built-in trick without copying it. Another user's private list reads as 404,
  not 403, so its existence isn't revealed.
- **Write:** owner only. A reader gets 403.
- **Following and forking public lists:** following (`trick_list_follows`) adds
  someone else's public list to the follower's library by reference; it drops
  out again if the owner makes it private. Forking copies a readable list into a
  new private list of the forker's (`trick_lists.forked_from_id` records the
  source) holding the same tricks, not copies of them. Because the fork is the
  forker's own list, those tricks stay readable to them even if the source later
  goes private: what was once shared stays usable by whoever saved it.

### Ordering

- `trick_list_items.position` is a **base62 fractional index**
  (`internal/fracindex`), `COLLATE "C"` so the database sorts it byte-wise the
  same way Go does, whatever the server's default collation.
- **Moves name neighbours, not indexes.** The client sends the positions of the
  items the moved one should sit between. An index computed against a stale
  view would silently land in the wrong place; stale neighbours fail with 409
  and the client reloads.
- **Rebalance on exhaustion.** Repeated inserts at the same boundary eventually
  exhaust the key space (`ErrExhausted`). The move then rewrites the whole list
  with evenly spread keys (`fracindex.Spread`) in the same transaction.

### Practice logs

- **Hybrid grain:** a log is either one `observation` or a rolled-up `summary`
  (attempts plus sum/max/min), never a stored average, so statistics fold both
  with associative rollups. A trigger rejects mixing grains for the same
  (session, trick, metric) and a log whose user disagrees with its session's.
- **Metrics are `catches` and `duration`.** A pass/fail `qualify` metric was
  dropped along with its `successes` column and `consistency` goal stat; a
  qualifying run is a catches goal with a threshold.

## Consequences

- The API needs a database; without `DATABASE_URL` the server still serves the
  stateless siteswap endpoints.
- Frontend API types are generated from the server's OpenAPI spec
  (`make ts-types`), so a response change fails the frontend build.
- Seeded media links hotlink libraryofjuggling.com rather than being proxied.
- Editing migrations in place means this batch can't be applied to a database
  that already holds data; reset instead (`make db-reset`).
