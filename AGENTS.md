# Go Juggle

Go library and toolkit for analyzing, generating, and visualizing siteswap juggling patterns: a core library (`pkg/siteswap`), a CLI, a REST API server backed by Postgres for per-user data, and a React frontend.

This file holds what every task needs. Read the area's own file before working there:

- `apps/web/AGENTS.md`: the React frontend: running it, Storybook, its conventions (icons, colors, breakpoints, Mantine, query keys, API types, accessibility), stories, and the Mantine and Storybook MCP servers.
- `doc/agents/backend.md`: the Go packages in detail, the core library's tests, migrations.
- `doc/agents/testing.md`: how the Go, vitest, Storybook, coverage and e2e tests run, before writing or running tests.

## Commands

```bash
make generate   # regenerate the peg parser (after editing grammar.peg)
make dev        # develop: the server (`make run`) and the Vite dev server with hot reload, on :5173
make wasm       # build the wasm module with TinyGo when its sources changed (scripts/tinygo.sh installs the pinned version on first use)
make build      # build the wasm module, bin/siteswap-cli, bin/server; typecheck every workspace package
make test       # build wasm, then go test ./... and every workspace package's vitest suite
make lint       # Go: golangci-lint run --fix (formats too). TypeScript: oxfmt, then oxlint
make go-tools   # prebuild golangci-lint and sqlc into this checkout's bin/
make run        # start the server on :8080 with the dev database (starts, migrates and seeds it)
make serve      # build the frontend, then `make run`: the app as deployed, on :8080
make frontend   # install deps and build the web app into static/app
make e2e        # Playwright end-to-end tests against the built app (builds it, starts the server itself)
```

The TypeScript side is a pnpm workspace (`apps/*`, `packages/*`, `tools/*`); the root `package.json`'s `lint`, `typecheck`, `test` and `test:update` scripts run in every package that defines them.

### Database

The trick library, lists, and practice log need Postgres; the siteswap endpoints work without it. There are two ways to get one, and **never a third: don't run, start or inspect Postgres containers by hand.**

```bash
scripts/with-postgres make test   # tests: a throwaway server for this one command
make db-up                        # running the app: the dev container, migrated
```

- `scripts/with-postgres <command>` needs no container or running server, so use it for tests, and whenever `localhost:5432` or docker/podman can't be reached (as in most agent sandboxes). `scripts/with-postgres make dev` runs the app on it, seeded, until Ctrl-C throws it away.
- In a linked worktree, the browser pane's `preview_start` runs the main checkout's `.claude/launch.json` there, not this worktree's code: start `make dev` in a terminal instead (`make dev PORT=8123` beside another worktree's) and open the URL Vite prints.
- A sandbox that forbids all sockets can't run a server at all. Codex's does by default: ask to run the command outside it, or set `network_access = true` under `[sandbox_workspace_write]` in `~/.codex/config.toml`.
- `cmd/devdb` runs the dev container with a dev and a test database. Each linked git worktree gets its own pair, so branches can't break each other's migrations. `go run ./cmd/devdb --help` lists the rest (`url`, `reset`, `down`, `rollback`, `status`, `psql`, `destroy`; `--test` targets the test database).
- Without `DATABASE_URL`, the Postgres-backed Go tests **skip and still report `ok`**: a plain `go test` has not run them.

Seeded logins: `dev@example.com` / `devpassword123` (has example tricks and lists), `test@example.com` / `testpassword123`, and `admin@example.com` / `adminpassword123` (an admin, for the admin panel).

## Architecture

- `pkg/siteswap/`: core library: parsing (`parser.go`, `grammar.peg`), validation, states, generation, diagrams, graphs. No web dependencies; importable on its own.
- `pkg/prelude/`: the few generic slice helpers the standard library leaves out (`Sum`, `Map`, `JoinStringer`).
- `internal/siteswapsvc/`, `internal/service/`, `internal/web/`, `internal/db/`, `internal/builtin/`, `internal/devseed/`, `internal/fracindex/`, `cmd/*`: the backend, described in `doc/agents/backend.md`. `internal/service/` is the service layer between the core library, the database, and the applications.
- `apps/web/`: React 19 + Vite + Mantine + TanStack Query SPA. Builds into `static/app`. Mini apps are registered in `src/appRegistry.ts`, which holds a loader per app so each page is its own chunk; `apps/web/scripts/check-bundle-size.mjs` keeps the first load within budget. E2E tests in `apps/web/e2e/` (Playwright).
- `packages/`: TypeScript libraries the web app builds on (the animator, JIF I/O, the audio tracker, the siteswap WASM loader); `packages/README.md` says what each one is for. Every package extends the root `tsconfig.base.json` and is linted by oxlint from the root `.oxlintrc.json`.
- `tools/audio-model/`: Python (run with `uv`) that labels recordings and trains and evaluates the Audio Counter's model, written to `packages/audio-tracker-core/src/model.json`. Its README has the workflow. Not part of any build or CI job.
- `doc/adr/`: architecture decision records.

## Workflow

- Do work in a dedicated git worktree on its own branch off `main`, not directly in the primary checkout. This keeps `main` clean and lets multiple tasks run side by side.
- If a sandbox mounts `.git` read-only, create the worktree before starting the session. In the Codex app, choose Worktree and select `main` when starting the chat. In a host terminal, run `git worktree add -b chore/my-task ../go-juggle-my-task main`, then open that directory in Codex or start `claude` from its root. For an existing Codex session, approve only the Git operation that needs to write shared metadata.
- `make lint`, `make fmt`, and the `make sqlc` targets build their tools into the current checkout's `bin/` on demand. Run `make go-tools` in a fresh worktree before starting a sandboxed session if it cannot download or build Go tools.
- When the task is done, push the branch and open a PR (`gh pr create`) rather than merging or pushing directly to `main`.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/#specification): `<type>[optional scope]: <description>` (types: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `ci`, ...). When the work is tied to a GitHub issue, reference it in the footer (`Refs #93`), or with a closing keyword (`Closes #93`) if the commit/PR fully resolves it.
- Branch names: `<type>/<issue-number>-<short-slug>` (e.g. `feat/93-uniform-commit-format`); drop the issue number when there isn't one.
- PRs that resolve an issue should say so in the description with a closing keyword (`Closes #93`, `Fixes #93`) so merging auto-closes it.
- A PR description describes what the branch actually contains. Check each claim (paths, counts, features) against the diff before writing it.
- Agents do not write changelog entries (`apps/web/src/content/changelog.md`, the /changelog page). The owner writes them by hand before the final PR: generated entries read as slop, and every PR editing the same top of the file conflicts. Leave the file alone, and say in the PR description what a user would notice, so the owner can write the entry from it.

## Conventions

- Before adding something, make sure it does not exist yet
- Run `make test` and `make lint` before committing. `make test` runs the Postgres-backed tests against the test database: `make db-up` first, or `scripts/with-postgres make test`.
- Generated files are never edited by hand: `grammar.peg.go` (`make generate`), `internal/db/gen/` (`make sqlc`), `apps/web/src/api/schema.ts` (`make ts-types`), `static/app/`. CI fails if `internal/db/gen` or `schema.ts` is stale (`make sqlc-check`, `make ts-types-check`).
- Primary keys are UUIDv7 generated by the client (`apps/web/src/lib/uuid.ts`) and sent in create requests.
- No em dashes in TypeScript code, comments or UI strings (the `gojuggle/no-em-dash` rule in `lint/gojuggle-plugin.js` enforces it).
- TypeScript and JavaScript formatting belongs to oxfmt (`.oxfmtrc.json`: single quotes, no semicolons, 100 columns; Prettier-compatible, and it honours `// prettier-ignore`), so no diff argues about it. `pnpm run format` (part of `make lint`) writes it, `pnpm run lint` checks it, and CI fails on an unformatted file. CSS and Markdown are left alone on purpose: they are hand-aligned in places (the keyframe table in JugglingErrorPage.css, the tables in packages/README.md). The one-off reformat of the whole workspace is listed in `.git-blame-ignore-revs`, which `make hooks-install` points git at.
