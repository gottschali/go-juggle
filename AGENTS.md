# Go Juggle

Go library and toolkit for analyzing, generating, and visualizing siteswap juggling patterns: a core library (`pkg/siteswap`), a CLI, a REST API server backed by Postgres for per-user data, and a React frontend.

This file holds what every task needs. Read the area's own file before working there:

- `apps/web/AGENTS.md`: the React frontend: running it, Storybook, its conventions (icons, colors, breakpoints, Mantine, query keys, API types, accessibility), stories, and the Mantine and Storybook MCP servers.
- `doc/agents/backend.md`: the Go packages in detail, the core library's tests, migrations.
- `doc/agents/testing.md`: how the Go, vitest, Storybook, coverage and e2e tests run, before writing or running tests.

## Commands

```bash
make generate   # regenerate the peg parser (after editing grammar.peg)
make wasm       # build the wasm module with TinyGo (scripts/tinygo.sh installs the pinned version on first use)
make build      # build the wasm module, bin/siteswap-cli, bin/server; typecheck every workspace package
make test       # build wasm, then go test ./... and every workspace package's vitest suite
make lint       # Go: golangci-lint fmt + run --fix. TypeScript: prettier --write, then eslint
make run        # start the server on :8080 with the dev database (starts and migrates it)
make serve      # build the frontend, then `make run`: the app as deployed, on :8080
make frontend   # install deps and build the web app into static/app
make e2e        # Playwright end-to-end tests (starts both servers itself)
```

The TypeScript side is a pnpm workspace (`apps/*`, `packages/*`, `tools/*`); the root `package.json`'s `lint`, `typecheck`, `test` and `test:update` scripts run in every package that defines them.

### Database

The trick library, lists, and practice log need Postgres; the siteswap endpoints work without it. `cmd/devdb` runs Postgres in a podman/docker container with a dev and a test database.

```bash
make db-up      # start Postgres, create dev + test databases, migrate both
```

`go run ./cmd/devdb --help` lists the rest (`down`, `rollback`, `status`, `psql`, `destroy`; `--test` targets the test database). Without `DATABASE_URL`, the Postgres-backed Go tests skip rather than fail.

Seeded logins: `dev@example.com` / `devpassword123` (has example tricks and lists), `test@example.com` / `testpassword123`, and `admin@example.com` / `adminpassword123` (an admin, for the admin panel).

## Architecture

- `pkg/siteswap/`: core library: parsing (`parser.go`, `grammar.peg`), validation, states, generation, diagrams, graphs. No web dependencies; importable on its own.
- `pkg/prelude/`: the few generic slice helpers the standard library leaves out (`Sum`, `Map`, `JoinStringer`).
- `internal/siteswapsvc/`, `internal/service/`, `internal/web/`, `internal/db/`, `internal/builtin/`, `internal/devseed/`, `internal/fracindex/`, `cmd/*`: the backend, described in `doc/agents/backend.md`. `internal/service/` is the service layer between the core library, the database, and the applications.
- `apps/web/`: React 19 + Vite + Mantine + TanStack Query SPA. Builds into `static/app`. Mini apps are registered in `src/appRegistry.ts`, which holds a loader per app so each page is its own chunk; `apps/web/scripts/check-bundle-size.mjs` keeps the first load within budget. E2E tests in `apps/web/e2e/` (Playwright).
- `packages/`: TypeScript libraries the web app builds on (the animator, JIF I/O, the audio tracker, the siteswap WASM loader); `packages/README.md` says what each one is for. Every package extends the root `tsconfig.base.json` and lints with `@gojuggle/eslint-config` (`packages/eslint-config`), adding only its own overrides.
- `tools/audio-model/`: Python (run with `uv`) that labels recordings and trains and evaluates the Audio Counter's model, written to `packages/audio-tracker-core/src/model.json`. Its README has the workflow. Not part of any build or CI job.
- `doc/adr/`: architecture decision records.

## Workflow

- Do work in a dedicated git worktree on its own branch off `main`, not directly in the primary checkout. This keeps `main` clean and lets multiple tasks run side by side.
- When the task is done, push the branch and open a PR (`gh pr create`) rather than merging or pushing directly to `main`.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/#specification): `<type>[optional scope]: <description>` (types: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `ci`, ...). When the work is tied to a GitHub issue, reference it in the footer (`Refs #93`), or with a closing keyword (`Closes #93`) if the commit/PR fully resolves it.
- Branch names: `<type>/<issue-number>-<short-slug>` (e.g. `feat/93-uniform-commit-format`); drop the issue number when there isn't one.
- PRs that resolve an issue should say so in the description with a closing keyword (`Closes #93`, `Fixes #93`) so merging auto-closes it.
- A PR description describes what the branch actually contains. Check each claim (paths, counts, features) against the diff before writing it.
- Agents do not write changelog entries (`apps/web/src/content/changelog.md`, the /changelog page). The owner writes them by hand before the final PR: generated entries read as slop, and every PR editing the same top of the file conflicts. Leave the file alone, and say in the PR description what a user would notice, so the owner can write the entry from it.

## Conventions

- Before adding something, make sure it does not exist yet
- Run `make test` and `make lint` before committing. `make test` runs the Postgres-backed tests against the test database, so `make db-up` first.
- Generated files are never edited by hand: `grammar.peg.go` (`make generate`), `internal/db/gen/` (`make sqlc`), `apps/web/src/api/schema.ts` (`make ts-types`), `internal/web/mock_*_test.go` (mockery, `make mocks`; `.mockery.yml`), `static/app/`. CI fails if `internal/db/gen`, `schema.ts` or the mocks are stale (`make sqlc-check`, `make ts-types-check`, `make mocks-check`).
- Primary keys are UUIDv7 generated by the client (`apps/web/src/lib/uuid.ts`) and sent in create requests.
- No em dashes in TypeScript code, comments or UI strings (`@gojuggle/eslint-config`'s `gojuggle/no-em-dash` rule enforces it).
- TypeScript and JavaScript formatting belongs to prettier (`prettier.config.js`: single quotes, no semicolons, 100 columns), so no diff argues about it. `pnpm run format` (part of `make lint`) writes it, `pnpm run lint` checks it, and CI fails on an unformatted file. CSS and Markdown are left alone on purpose; `.prettierignore` says why. The one-off reformat of the whole workspace is listed in `.git-blame-ignore-revs`, which `make hooks-install` points git at.
<<<<<<< HEAD
=======
- Visible UI changes require user confirmation; verify them in the browser (the e2e setup captures screenshots on failure; `make serve` runs the built app). For a component change, the `storybook` preview in `.claude/launch.json` is usually the quicker way to show it.
- Frontend stories: a new or changed component under `src/components` gets a `Foo.stories.tsx` beside it when it has states worth seeing on their own: variants, empty/error/loading, signed in or out, a modal's contents. Pure layout wrappers, one-off page glue and components that only pass data through don't need one. One story per meaningfully different state, from props the real call sites pass; no story-specific harness components. A story needs no setup of its own: providers, CSS and the API come from `.storybook/preview.tsx` and `.storybook/msw-handlers.ts`. When several stories need the same thing, add it there (a provider to the preview, a named handler such as `signedIn` to the handlers) rather than mocking `fetch` or wrapping providers in the story. Shared example data (a trick, tags, lists) lives in `msw-handlers.ts` too, exported for stories to pass as args. Mocks are written with the `http` that `msw-handlers.ts` exports (`openapi-msw` over the generated `schema.ts`), not msw's own: a path, method, request body or response the API doesn't have is a type error, so after `make ts-types` the typecheck points at every mock the API change broke. Write the route as in the spec (`'/tricks/{id}/tags/{tagId}'`, no `/api/v1`) and answer with `response(200).json(...)`; an error is `response('default').json({ type: 'about:blank', detail }, { status })`. Stories an agent writes carry `tags: ['ai-generated']`.
- Stories are also what agents learn the components from (the Storybook MCP's `docs-show`), so write them for that. Each story shows one concept: a story per state, not a grid of every size and variant. Give each a JSDoc comment saying when you would use what it shows, not restating its args ("From a Save to list menu: the list is created and the item put on it."). The component's own JSDoc, above its export, says what it is for and what to use instead where that is easy to confuse. Both end up in the manifest.
- Frontend play functions only where they assert something rendering alone doesn't: an interaction's result (`onChange` called, a panel opened), an aria state, async MSW data arriving (`findBy*`), a portal's content (query `canvasElement.ownerDocument.body`). A variant story that only renders needs none, since rendering it is already the test. Take `canvas` and `userEvent` from the play arguments and `expect`/`fn`/`within` from `storybook/test`.
- Stories or e2e: a component's states and interactions are stories, mocked and fast. Anything that needs the real server, the database, routing across pages, or a cookie surviving a reload is a Playwright test in `apps/web/e2e`. Don't add an e2e test for something a story can show.

## Mantine docs for agents

`.mcp.json` registers Mantine's MCP server (`@mantine/mcp-server`: component props, hook signatures, guides), and `.claude/skills/mantine-{form,combobox,custom-components}` are Mantine's own skills, installed with `npx skills add mantinedev/skills` and pinned in `skills-lock.json` (`npx skills update -p` refreshes them). The whole documentation as plain text is at https://mantine.dev/llms.txt. Check a Mantine API there rather than from memory: the app is on Mantine 9.

## Storybook MCP for agents

`.mcp.json` also registers Storybook's MCP server (`@storybook/addon-mcp`) as `storybook`, at `http://localhost:6006/mcp`. It only answers while Storybook runs (`cd apps/web && pnpm run storybook`, or the `storybook` preview in `.claude/launch.json`), so start it before UI work. Mantine's own components are documented by the `mantine` server; the `storybook` server knows the app's components, from their stories and JSDoc.

- Before using one of the app's components, look it up with `docs-list` and `docs-show`, and pass it only props shown there or in its stories. A story's name may not match a prop's name.
- `get-storybook-story-instructions` before writing or changing a story, then the story conventions under Conventions.
- `stories-find-by-component` lists the stories that render a component you changed; `test-run` runs them, including accessibility checks. `pnpm run test-storybook` runs every story.
- `stories-preview` gives links to the changed stories: include them when asking the user to confirm a visible change. After a UI change touching several components, `review-create` puts a curated review of the affected stories in Storybook (agentic review, `experimentalReview` in `.storybook/main.ts`); link it in the PR.
- `stories-changed` lists the stories your uncommitted changes affect (Storybook's change detection, from `git diff`).

## Testing

- Go: `make test`, which includes the Postgres-backed tests in `internal/db`, `internal/service` and `internal/builtin`. Each such test gets a database of its own, cloned from a template migrated once per package (`internal/db/dbtest.NewPool`), so it sees only its own rows and needs no unique names or cleanup; a package that uses it calls `dbtest.Main` from its `TestMain`. Most files in `pkg/siteswap` have an associated `_test.go`. CI's `go-test` job runs a `postgres:17-alpine` service and sets `DATABASE_URL`, so a test that skips on a plain `make test` still runs there.
- Go assertions use testify (`testifylint` enforces its idioms): `require` where the test cannot go on, `assert` otherwise. A call that must succeed is `v := must.OK(f())(t)` (`internal/must`), not an assignment plus `require.NoError`.
- TypeScript unit tests (vitest, one suite per workspace package) need the wasm module; `make test` builds it first.
- The wasm module is built with TinyGo (`doc/adr/0005-tinygo-for-the-wasm-module.md`), where `int` and `uint` are 32 bits wide. `make test` and CI also run `pkg/siteswap` and `internal/siteswapsvc` with `GOARCH=386` to catch code that assumes 64; give anything that needs the room an explicit `int64`/`uint64`. Keep `internal/siteswapsvc` free of server packages: its imports are the module's size.
- Storybook: `cd apps/web && pnpm run test-storybook` runs every story (and its play function) as a vitest test in headless Chromium; `make test` does not run it, CI's `workspace` job does. Run it after adding or changing stories, or a component that has them.
- Coverage: CI reports coverage of `pkg/` and `internal/` (not `cmd/`) on each PR (a sticky comment with the change against `main`, per file) and fails below 70%; raise the floor as the total climbs. `cmd/coverage-report` makes the report and the README badge; each push to `main` stores its profile and badge on the orphan `coverage` branch.
- E2E: `make e2e` runs Playwright against the Vite dev server and Go backend; the Playwright config boots both automatically and reuses already-running ones locally. First-time setup: `cd apps/web && pnpm exec playwright install chromium`. CI runs e2e on every push to `main`, but on a PR only while it carries the `e2e` label (`.github/workflows/e2e.yml`); add the label (`gh pr edit --add-label e2e`) to a PR that changes routing, auth, the server or anything else only e2e covers.
>>>>>>> d0fc9e8d (build: make run uses the dev database, make serve the built app)
