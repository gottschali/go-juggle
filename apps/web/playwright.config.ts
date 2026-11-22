import { defineConfig, devices } from '@playwright/test'

// E2E-only ports, deliberately different from the normal dev ports
// (5173/8080), so a server left running from interactive `pnpm dev` never
// collides with (or gets mistakenly reused by) a test run. Playwright spawns
// both servers itself and tears them down when the run ends; the only
// exception is reuseExistingServer locally, which lets repeated local test
// runs reuse a still-running e2e server instead of failing on "port in use".
const FRONTEND_PORT = 5183
const BACKEND_PORT = 8099

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${FRONTEND_PORT}`,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // A phone: below the sm breakpoint, so the navbar is a drawer and
      // modals are bottom sheets. Pixel 7 runs on Chromium, so CI needs no
      // second browser.
      name: 'mobile',
      use: { ...devices['Pixel 7'] },
      // The game is played on a keyboard.
      testIgnore: 'game.spec.ts',
    },
  ],
  webServer: [
    {
      // Playwright passes its own environment through to the server, so a
      // DATABASE_URL in scope gives the run the DB-backed routes (auth,
      // tricks, lists) and migrates on startup -- that is how CI's e2e job
      // and `make e2e` (its second run) work. Without one the server still boots, serving
      // only the siteswap endpoints.
      command: 'cd ../.. && go run ./cmd/server',
      url: `http://127.0.0.1:${BACKEND_PORT}/api/v1/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: { PORT: String(BACKEND_PORT) },
    },
    {
      command: 'pnpm run dev',
      url: `http://localhost:${FRONTEND_PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: { VITE_PORT: String(FRONTEND_PORT), VITE_BACKEND_PORT: String(BACKEND_PORT) },
    },
  ],
})
