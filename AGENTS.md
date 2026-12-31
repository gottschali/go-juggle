# Go Juggle

Go library and toolkit for analyzing, generating, and visualizing siteswap juggling patterns: a core library (`pkg/siteswap`), a CLI, a REST API server backed by Postgres for per-user data, and a React frontend.

This file holds what every task needs. Read the area's own file before working there:

- `apps/web/AGENTS.md`: the React frontend: running it, Storybook, its conventions (icons, colors, breakpoints, Mantine, query keys, API types, accessibility), stories, and the Mantine and Storybook MCP servers.
- `doc/agents/backend.md`: the Go packages in detail, the core library's tests, migrations.
- `doc/agents/testing.md`: how the Go, vitest, Storybook, coverage and e2e tests run, before writing or running tests.

## Commands

```bash
make setup      # install locked workspace dependencies, download Go modules and warm tool caches
make grammar    # regenerate the peg parser (after editing grammar.peg)
make dev        # develop: the server (`make run`) and the Vite dev server with hot reload, on :5173
make wasm       # build the wasm module with TinyGo when its sources changed (scripts/tinygo.sh installs the pinned version on first use)
make build      # build the wasm module, bin/siteswap-cli, bin/server; typecheck every workspace package
make test       # test-go, test-386 and test-web (only test-web needs wasm)
make lint       # Go: golangci-lint run --fix (formats too). TypeScript: oxfmt, then oxlint
make lint-go    # check Go without fixes
make lint-web   # check workspace formatting and lint without fixes
make go-tools   # warm the shared Go caches for golangci-lint and sqlc
make generate   # regenerate sqlc, frontend API types and MCP definitions
make generate-check  # compare those outputs without changing the checkout
make run        # start the server on :8080 with the dev database (starts, migrates and seeds it)
make serve      # build the frontend, then `make run`: the app as deployed, on :8080
make frontend   # install deps and build the web app into static/app
make e2e        # Playwright end-to-end tests against the built app (builds it, starts the server itself)
```

The TypeScript side is a pnpm workspace (`apps/*`, `packages/*`, `tools/*`); the root `package.json`'s `lint`, `typecheck`, `test` and `test:update` scripts run in every package that defines them.

### Go tools

Each tool has an independent module graph. CI reads the linter version from its modfile.
To update a tool, replace `<version>` with the desired tag and commit the corresponding `.mod` and `.sum` files.

```bash
go get -tool -modfile=tools/golangci-lint.mod github.com/golangci/golangci-lint/v2/cmd/golangci-lint@<version>
go get -tool -modfile=tools/sqlc.mod github.com/sqlc-dev/sqlc/cmd/sqlc@<version>
```

### Database

The trick library, lists, and practice log need Postgres; the siteswap endpoints work without it.
There are two ways to get one. Don't run, start or inspect Postgres containers by hand.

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

- `pkg/siteswap/`: core library: parsing (`parser.go`, `grammar.peg`), validation, states, generation, diagrams, graphs. Importable on its own.
- `pkg/prelude/`: reusable (often generic) Go helpers the Standard library leaves out.
- `internal` holds various internal packages
  - `internal/siteswapsvc/`
  - `internal/service/` the service layer between core library, DB, and applications
  - `internal/web/`
  - and various other utility packages
- `cmd/*`: the backend `server`, described in `doc/agents/backend.md`, and various utility commands.
- `apps/web/`: React 19 + Vite + Mantine + TanStack Query SPA. Builds into `static/app`.

- `apps/garmin/`: the Garmin watch app (Monkey C), which speaks the open format in `doc/watch/contract.md`. Its `README.md` says how to build, test and install it.
- `packages/`: TypeScript libraries the web app builds on (the animator, JIF I/O, the audio tracker, the siteswap WASM loader).
- `tools/audio-model/`: Python (run with `uv`) that labels recordings and trains and evaluates the Audio Counter's model, written to `packages/audio-tracker-core/src/model.json`.
- `doc/adr/`: architecture decision records.
- When working on a particular feature, consider the specific agents instructions and readme for those folders.
- A test (`cmd/siteswap-cli/sync_test.go`) holds the CLI to the API: every siteswap operation has a command, every query parameter a flag, and `--json` the same answer.

## Workflow

- Use worktrees to split the sessions
- If you are stuck repeatedly or find an unrelated issue you should report this for the user.
- Sandbox
  - creating the worktree before the session can avoide the issue that `.git` is ounted read-only.
  - `go tool` uses Go's module and build caches across worktrees. Run `make go-tools` outside a restricted sandbox if the tools are missing or their versions changed.
- `main` is protected, open a (draft) PR when done.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/#specification): `<type>[optional scope]: <description>` (types: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `ci`, ...).
- Branch names: `<type>/<issue-number>-<short-slug>` (e.g. `feat/93-uniform-commit-format`); drop the issue number when there isn't one.
- PRs that resolve an issue should say so in the description with a closing keyword (`Closes #93`, `Fixes #93`) so merging auto-closes it.
- A PR description describes what the branch actually contains. Check each claim (paths, counts, features) against the diff before writing it.
- every non-trivial piece of text in the human visible UI must be human written or approved in the final PR
  - during development it is fine, also for internal or dev-only routes.
- Before commit run `make lint`.
- Before push: For non-trivial changes run `make test` and `make e2e` if appropriate.
  Test runs the Postgres-backed tests against the test database: `make db-up` first, or `scripts/with-postgres make test`.

## Principles
- **Commensurability** apply reasonable effort for the task.
  Given an error, it makes sense to reproduce it and test it.
  But if we are experimenting on an UI, we should not waste time on writing countless stories and tests until it is stable.
  Also testing if applied badly costs us time in development.
  Some small unit tests and covering edge cases make of course sense.
  But before adding a heavy e2e test rather think about it.
  
- **Avoid Duplication**. Before adding something, make sure it does not exist yet. Make reusable components.

- **Consisteny**. As above, make use of reusable components and proven patterns, both in the API and the UI.

- **Modularity**. If you find bad architecture patterns, flag them, rather than working against them.

- **Minimality**. Less is more. Perfection is when there is nothing to take away or something like this.

## Conventions

- Primary keys are UUIDv7 generated by the client (`apps/web/src/lib/uuid.ts`) and sent in create requests.
- When adding new entitities or database related features it makes sense to add seed values to see them in the dev db.
- Generated files are never edited by hand: `grammar.peg.go` (`make grammar`), `internal/db/gen/` (`make sqlc`), `apps/web/src/api/schema.ts` (`make ts-types`), `static/app/`. CI fails if `internal/db/gen` or `schema.ts` is stale (`make sqlc-check`, `make ts-types-check`).
- No LLMesque UI patterns, e.g. `gojuggle/no-em-dash`
- oxfmt for TypeScript.
