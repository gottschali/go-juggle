// The same stylesheets, in the same order, as src/main.tsx.
import '@mantine/core/styles.layer.css'
import '@mantine/notifications/styles.layer.css'
import '@mantine/spotlight/styles.layer.css'
import 'mantine-datatable/styles.layer.css'
import '../src/index.css'
import { MantineProvider, mergeThemeOverrides } from '@mantine/core'
import { Notifications } from '@mantine/notifications'
import type { Preview } from '@storybook/react-vite'
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { mswLoader } from 'msw-storybook-addon/csf3'
import { useState, type ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { cssVariablesResolver } from '../src/colors'
import { ActiveSessionContext } from '../src/context/activeSession'
import { reportMutationError } from '../src/lib/notify'
import { theme } from '../src/theme'
import { mswHandlers } from './msw-handlers'

/**
 * The app's theme, with transitions completing at once when reduced motion
 * is preferred, as the test browser does (vite.config.ts): a play function
 * then finds a modal or menu open rather than fading in. Storybook in a
 * browser keeps the app's animations.
 */
const storyTheme = mergeThemeOverrides(theme, { respectReducedMotion: true })

/**
 * The provider tree of src/main.tsx, with a fresh query cache per story and
 * no retries; a failed mutation shows its notification, as in the app. The router starts at `route` (a story's `parameters.route`), '/'
 * by default; a list is the history so far, ending at the current page.
 */
function Providers({ route, children }: { route?: string | string[]; children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        mutationCache: new MutationCache({
          onError: (error, _variables, _context, mutation) => reportMutationError(error, mutation),
        }),
        defaultOptions: { queries: { retry: false } },
      }),
  )
  return (
    <QueryClientProvider client={queryClient}>
      <MantineProvider
        theme={storyTheme}
        defaultColorScheme="auto"
        cssVariablesResolver={cssVariablesResolver}
      >
        <Notifications limit={3} />
        <MemoryRouter initialEntries={[route ?? '/'].flat()} initialIndex={Infinity}>
          {children}
        </MemoryRouter>
      </MantineProvider>
    </QueryClientProvider>
  )
}

const preview: Preview = {
  decorators: [
    // The running practice session, which App's ActiveSessionProvider works
    // out from the API: a story sets it with `parameters.activeSession`
    // (none by default).
    (Story, { parameters }) => (
      <ActiveSessionContext.Provider
        value={{ session: null, forgotten: false, suggestedEnd: null, ...parameters.activeSession }}
      >
        <Story />
      </ActiveSessionContext.Provider>
    ),
    (Story, { parameters }) => (
      <Providers route={parameters.route}>
        <Story />
      </Providers>
    ),
  ],
  loaders: [mswLoader()],
  async beforeEach({ msw }) {
    msw.use(...mswHandlers)
  },
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },

    // Every story runs axe, and a violation fails `pnpm run test-storybook`.
    a11y: { test: 'error' },
  },
}

export default preview
