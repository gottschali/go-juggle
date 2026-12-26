# Go Juggle frontend

React 19 + Vite + [Mantine](https://mantine.dev) + [TanStack Query](https://tanstack.com/query) SPA for the Go Juggle API.

## Commands

```bash
pnpm run dev        # Vite dev server on :5173, proxies /api to the Go backend on :8080
pnpm run build      # typecheck and build into ../../static/app (served by the Go server)
pnpm run lint       # oxfmt --check + oxlint (from the repo root)
pnpm run test:e2e   # Playwright end-to-end tests against the built app (`make e2e` builds it first)
```

First-time e2e setup: `pnpm exec playwright install chromium`.

## API client

The frontend uses [ky](https://github.com/sindresorhus/ky) as a lightweight wrapper around `fetch` to keep API calls small and consistent (prefix URLs, retries, and JSON helpers).

## API types

`src/api/types.ts` names the types in `src/api/schema.ts`, which is generated from the server's OpenAPI spec. After changing a request or response in `internal/web`, run `make ts-types` from the repo root and commit the result.

## End-to-end tests

`e2e/` contains Playwright tests configured in `playwright.config.ts`. They run against the built app served by the Go server on port 8099, which Playwright builds and starts itself. `make e2e` from the repo root builds the frontend first and runs the tests without and with the database. A failed test leaves a screenshot under `test-results/`.
