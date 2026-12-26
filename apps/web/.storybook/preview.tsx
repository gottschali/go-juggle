// The same stylesheets, in the same order, as src/main.tsx.
import '../src/i18n'
import '@mantine/core/styles.layer.css'
import '@mantine/notifications/styles.layer.css'
import '@mantine/spotlight/styles.layer.css'
import 'mantine-datatable/styles.layer.css'
import '../src/index.css'
import { MantineProvider, mergeThemeOverrides } from '@mantine/core'
import { Notifications, notifications } from '@mantine/notifications'
import type { Preview } from '@storybook/react-vite'
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { mswLoader } from 'msw-storybook-addon/csf3'
import { configure } from 'storybook/test'
import { useState, type ReactNode } from 'react'
import { NuqsTestingAdapter } from 'nuqs/adapters/testing'
import { MemoryRouter } from 'react-router-dom'
import { cssVariablesResolver } from '../src/colors'
import { ActiveSessionContext } from '../src/context/activeSession'
import { reportMutationError } from '../src/lib/notify'
import { configureOutbox, practiceOutbox } from '../src/lib/outbox/instance'
import { ensureSession } from '../src/lib/session'
import { theme } from '../src/theme'
import { mswHandlers, signedInUser } from './msw-handlers'

// How long a play function's `findBy` and `waitFor` wait: the default, a
// second, is too short for a story's first load on a busy machine.
configure({ asyncUtilTimeout: 5000 })

/**
 * Practice writes go through the outbox (ADR 0004), which sends only the
 * signed-in user's and is set up by src/main.tsx. In a story the writer is
 * signedInUser, whatever `auth/me` answers, so a story that logs practice
 * needs no sign-in of its own.
 */
configureOutbox({ currentUser: () => signedInUser.id })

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
          onMutate: async (_variables, mutation, { client }) => {
            if (mutation.meta?.startsGuest) await ensureSession(client)
          },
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
          {/* The page's URL state (src/lib/urlState.ts) starts from the route's query. */}
          <NuqsTestingAdapter
            searchParams={[route ?? '/'].flat().at(-1)!.split('?')[1] ?? ''}
            hasMemory
          >
            {children}
          </NuqsTestingAdapter>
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
    // The outbox lives in IndexedDB: a write a story left unsent must not go out in the next.
    await practiceOutbox.discardUser(signedInUser.id)
    // The test runner reuses one page for many story files (isolate: false
    // in vite.config.ts), so what is global to the page must not carry over:
    // the notification queue is module state, and focus stays where the last
    // story left it.
    notifications.clean()
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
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
