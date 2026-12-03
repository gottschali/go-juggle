# Go Juggle frontend

React 19 + Vite + [Mantine](https://mantine.dev) + [TanStack Query](https://tanstack.com/query) SPA for the Go Juggle API.

## Commands

```bash
pnpm run dev        # Vite dev server on :5173, proxies /api to the Go backend on :8080
pnpm run build      # typecheck and build into ../static/app (served by the Go server)
pnpm run lint       # oxfmt --check + oxlint (from the repo root)
pnpm run test:e2e   # Playwright end-to-end tests (starts both servers if not running)
```

First-time e2e setup: `pnpm exec playwright install chromium`.

## API client

The frontend uses [ky](https://github.com/sindresorhus/ky) as a lightweight wrapper around `fetch` to keep API calls small and consistent (prefix URLs, retries, and JSON helpers). Reasonable alternatives would be the native `fetch` API directly, `axios`, or a generated OpenAPI client depending on how much functionality we want to add.

## API types

Types in `src/api/types.ts` are currently maintained by hand. The backend exposes an OpenAPI spec at `/api/v1/openapi.yaml`, so we should consider generating these types (for example with `openapi-typescript`) once the API surface stabilizes.

## End-to-end tests

`e2e/` contains Playwright smoke tests configured in `playwright.config.ts`. The config boots the Go backend and the Vite dev server itself and reuses already-running instances locally, so `npm run test:e2e` works standalone or alongside a running dev setup. On failure it captures a screenshot and page snapshot under `test-results/`.
