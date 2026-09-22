# Go Juggle

Go library and toolkit for analyzing, generating, and visualizing siteswap juggling patterns: a core library (`pkg/siteswap`), a CLI, a REST API server, and a React frontend.

## Commands

```bash
make generate   # regenerate the peg parser (after editing grammar.peg)
make build      # build bin/siteswap-cli and bin/server
make test       # go test ./...
make fmt        # golangci-lint fmt (Go formatters)
make lint       # fmt + golangci-lint --fix (Go) + eslint (frontend)
make run        # start the server on :8080 (serves API + built frontend)
make dev        # backend with live reload (air)
make frontend   # install deps and build the frontend into static/app
make e2e        # Playwright end-to-end tests (starts both servers itself)
```

Frontend development uses the Vite dev server with hot reload, proxying `/api` to the Go backend on :8080:

```bash
cd frontend && npm run dev   # http://localhost:5173 (run `make dev` alongside)
```

## Architecture

- `pkg/siteswap/` — core library: parsing (`parser.go`, `grammar.peg`), validation, states, generation, diagrams, graphs. No web dependencies; importable on its own.
- `internal/service/` — service layer between the core library and the applications.
- `internal/web/` — gin router; REST API under `/api/v1` via huma (OpenAPI spec at `/api/v1/openapi.yaml`); serves the built frontend from `static/app` with an SPA fallback.
- `cmd/server`, `cmd/siteswap-cli` — entry points. The CLI uses Cobra.
- `frontend/` — React 19 + Vite + Mantine + TanStack Query SPA. Builds into `static/app`. E2E tests in `frontend/e2e/` (Playwright).

## Workflow

- Do work in a dedicated git worktree on its own branch off `main`, not directly in the primary checkout — keeps `main` clean and lets multiple tasks run side by side.
- When the task is done, push the branch and open a PR (`gh pr create`) rather than merging or pushing directly to `main`.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/#specification): `<type>[optional scope]: <description>` (types: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `ci`, ...). When the work is tied to a GitHub issue, reference it in the footer (`Refs #93`), or with a closing keyword (`Closes #93`) if the commit/PR fully resolves it.
- Branch names: `<type>/<issue-number>-<short-slug>` (e.g. `feat/93-uniform-commit-format`); drop the issue number when there isn't one.
- PRs that resolve an issue should say so in the description with a closing keyword (`Closes #93`, `Fixes #93`) so merging auto-closes it.

## Conventions

- Always run `make test` and `make lint` before committing.
- Whenever you extend the core library, add tests to the relevant `*_test.go` files in `pkg/siteswap/`.
- Generated files (`grammar.peg.go`, `static/app/`) are not edited by hand. The parser should rarely need changes; after editing `grammar.peg`, run `make generate`.
- Frontend API types in `frontend/src/api/types.ts` are maintained by hand for now; keep them in sync with the Go response types (generating them from the OpenAPI spec is planned).
- Visible UI changes require user confirmation; verify them in the browser (the e2e setup captures screenshots on failure).

## Testing

- Go: `make test`. Most files in `pkg/siteswap` have an associated `_test.go`.
- E2E: `make e2e` runs Playwright against the Vite dev server and Go backend; the Playwright config boots both automatically and reuses already-running ones locally. First-time setup: `cd frontend && npx playwright install chromium`.
