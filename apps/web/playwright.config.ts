import { defineConfig, devices } from '@playwright/test'

// The app as it is deployed: the frontend built into static/app (run
// `pnpm run build` first; `make e2e` and CI's e2e job do) and served, with
// the API, by the Go server. Faster to load than the Vite dev server, which
// compiles each module on first request, and the service worker and the
// server's Content-Security-Policy apply as in production.
//
// An E2E-only port, deliberately different from the normal dev port (8080),
// so a server left running from `make run` never collides with (or gets
// mistakenly reused by) a test run. Playwright starts the server itself and
// stops it when the run ends; locally, reuseExistingServer lets repeated
// runs reuse a still-running e2e server instead of failing on "port in use".
const PORT = 8099

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // CI's runner has two cores, for which Playwright's default is one worker.
  // Most of a test is waiting on the page, not the CPU, so two keep it busy.
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
    // The built app registers a service worker, which precaches the whole
    // app (some 6 MB) in every test's fresh context and slows its first
    // load. offline.spec.ts, which is about working offline, allows it.
    serviceWorkers: 'block',
    screenshot: 'only-on-failure',
  },
  projects: [
    // Each test runs in one project, not both: the phone by default, as the
    // tighter layout, and the desktop only for what a phone has not got
    // (tagged @desktop: keyboard play, the table layouts, the open navbar).
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      grep: /@desktop/,
    },
    {
      // A phone: below the sm breakpoint, so the navbar is a drawer and
      // modals are bottom sheets. Pixel 7 runs on Chromium, so CI needs no
      // second browser.
      name: 'mobile',
      use: { ...devices['Pixel 7'] },
      grepInvert: /@desktop/,
    },
  ],
  webServer: {
    // Playwright passes its own environment through to the server, so a
    // DATABASE_URL in scope gives the run the DB-backed routes (auth,
    // tricks, lists) and migrates on startup -- that is how CI's e2e job
    // and `make e2e` (its second run) work. Without one the server still
    // boots, serving only the siteswap endpoints. Built rather than `go run`:
    // CI builds bin/server in the background while the job sets up, so this
    // build is then a no-op.
    command: 'cd ../.. && go build -o bin/server ./cmd/server && exec bin/server',
    url: `http://127.0.0.1:${PORT}/api/v1/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: { PORT: String(PORT) },
  },
})
