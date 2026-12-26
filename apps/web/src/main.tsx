// The layered builds: Mantine's styles sit in a cascade layer, so the app's
// own CSS (index.css, CSS modules, the theme's classNames) overrides them
// without !important or out-specifying Mantine's selectors.
// First, so module-level i18next.t() calls in what follows see the resources.
import './i18n'
import '@mantine/core/styles.layer.css'
import '@mantine/notifications/styles.layer.css'
import '@mantine/spotlight/styles.layer.css'
import 'mantine-datatable/styles.layer.css'
import { MantineProvider } from '@mantine/core'
import { cssVariablesResolver } from './colors'
import { theme } from './theme'
import { MutationCache, QueryClient } from '@tanstack/react-query'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { HTTPError } from 'ky'
import { StrictMode, Suspense, lazy, startTransition } from 'react'
import { createRoot } from 'react-dom/client'
import { Navigate, RouterProvider, createBrowserRouter } from 'react-router-dom'
import { UrlStateProvider } from './lib/urlStateProvider'
import App from './App'
import { authQueries } from './api/auth'
import { apps, devApps, siteswapToolsOverview } from './appRegistry'
import { ErrorBoundary } from './components/ErrorBoundary'
import { LegacyProjectRedirect } from './components/LegacyProjectRedirect'
import { LegacyTrainerRedirect } from './components/LegacyTrainerRedirect'
import { RouterErrorPage } from './components/RouterErrorPage'
import './index.css'
import { HomePage } from './pages/HomePage'
import { MiniAppPage } from './pages/MiniAppPage'
import {
  AdminPage,
  GlossaryTermPage,
  BlogPage,
  BlogPostPage,
  BlogAuthorPage,
  HelpPage,
  NotFoundPage,
  ProfilePage,
  PublicProfilePage,
  SharedAchievementPage,
  ReceiveVideoPage,
  StaticPage,
} from './pages/lazyPages'
import { lexiconHref } from './lib/routes'
import { clearOldWasmCaches, reloadOnMissingChunk } from './lib/appUpdate'
import { trackKeyboardInset } from './lib/keyboardInset'
import { startPwaInstall } from './lib/pwaInstall'
import { registerServiceWorker } from './lib/serviceWorker'
import { reportMutationError } from './lib/notify'
import { Toasts } from './components/lazyToasts'
import { emitTourEvent } from './lib/tour'
import {
  checkRestoredOwner,
  isPersistedQuery,
  keepPersistedQueries,
  PERSIST_MAX_AGE_MS,
  queryPersister,
} from './lib/persistedQueries'
import { startPracticeOutbox } from './lib/outbox/setup'
import { ensureSession } from './lib/session'

const queryClient = new QueryClient({
  mutationCache: new MutationCache({
    // A write of the user's own data starts a guest first when signed out
    // (#446); the mutation waits for it.
    onMutate: async (_variables, mutation) => {
      if (mutation.meta?.startsGuest) await ensureSession(queryClient)
    },
    // Mutations tagged with a tour event report it to the guided tour.
    onSuccess: (data, variables, _context, mutation) => {
      const name = mutation.meta?.tourEvent
      if (name) emitTourEvent({ name, data, variables })
    },
    // A failure shows a notification, unless the mutation reports it itself.
    onError: (error, _variables, _context, mutation) => reportMutationError(error, mutation),
  }),
  defaultOptions: {
    // Writes outside the practice outbox (a trick's edit, a new list) need the
    // server: failing at once says so, where a mutation paused for the
    // connection shows a spinner and is gone after a reload.
    mutations: { networkMode: 'always' },
    queries: {
      refetchOnWindowFocus: false,
      // Siteswap queries run in the local WASM module, not over the network,
      // so don't pause them while the browser is offline.
      networkMode: 'always',
      // A 4xx (not found, not allowed, ...) won't go away by asking again;
      // only server and network errors are worth retrying.
      retry: (failureCount, error) =>
        !(error instanceof HTTPError && error.response.status < 500) && failureCount < 3,
    },
  },
})

keepPersistedQueries(queryClient)
startPracticeOutbox(queryClient)

const baseUrl = import.meta.env.BASE_URL
const routerBasename = baseUrl === '/' ? '/' : baseUrl.replace(/\/$/, '')

// One route per registered mini app, wrapped in the standard page chrome --
// except fullBleed apps (e.g. a canvas-heavy harness), which render as-is so
// they aren't squeezed into the title/description/Container layout.
//
// The page itself is imported on first render (App.tsx holds the Suspense
// boundary): one chunk per mini app, none of them in the entry chunk. An
// app's sub-routes share the one element, so moving between them (a trick
// list and a trick on it) doesn't remount the page.
const appRoutes = [siteswapToolsOverview, ...apps, ...devApps].flatMap((app) => {
  const path = app.to.replace(/^\//, '')
  const Page = lazy(app.load!)
  const element = app.fullBleed ? (
    <Page />
  ) : (
    <MiniAppPage title={app.label} description={app.pageDescription ?? app.description} to={app.to}>
      <Page />
    </MiniAppPage>
  )
  const below = [...(app.subRoutes ?? []), ...(app.viewRoutes ?? [])]
  return [path, ...below.map((sub) => `${path}/${sub}`)].map((p) => ({
    path: p,
    element,
  }))
})

const router = createBrowserRouter(
  [
    {
      path: '/',
      element: (
        <UrlStateProvider>
          <App />
        </UrlStateProvider>
      ),
      errorElement: <RouterErrorPage />,
      children: [
        { index: true, element: <HomePage /> },
        { path: 'receive-video', element: <ReceiveVideoPage /> },
        { path: 'profile', element: <ProfilePage /> },
        { path: 'u/:username', element: <PublicProfilePage /> },
        { path: 'achievements/:token', element: <SharedAchievementPage /> },
        { path: 'admin', element: <AdminPage /> },
        { path: 'about', element: <StaticPage name="about" /> },
        { path: 'privacy', element: <StaticPage name="privacy" /> },
        { path: 'changelog', element: <StaticPage name="changelog" /> },
        { path: 'jif', element: <StaticPage name="jif" /> },
        { path: 'watch', element: <StaticPage name="watch" /> },
        { path: 'help', element: <HelpPage /> },
        { path: 'help/:topic', element: <HelpPage /> },
        // The glossary's index is the Lexicon; its terms are filed under help.
        { path: 'help/glossary', element: <Navigate to={lexiconHref} replace /> },
        { path: 'help/glossary/:term', element: <GlossaryTermPage /> },
        { path: 'blog', element: <BlogPage /> },
        { path: 'blog/:slug', element: <BlogPostPage /> },
        { path: 'blog/authors/:authorId', element: <BlogAuthorPage /> },
        ...appRoutes,
        { path: 'apps/trainer', element: <LegacyTrainerRedirect /> },
        { path: 'apps/projects', element: <LegacyProjectRedirect /> },
        { path: 'apps/projects/:projectId', element: <LegacyProjectRedirect /> },
        // Inside the app, so the header and navigation stay: the way on.
        { path: '*', element: <NotFoundPage /> },
      ],
    },
  ],
  { basename: routerBasename },
)

// Earlier builds left a WASM module cache (~7 MB) per version behind.
void clearOldWasmCaches()

// A page that stayed open across a deploy may ask for code the server no
// longer has: reload into the deployed version.
reloadOnMissingChunk()

// Every page reads who is signed in, and the home page shows only a loader
// until it knows. index.html preloads the answer, so it is usually here by
// now: render once it is, so the first render is the page itself, but wait
// no longer than AUTH_WAIT_MS for a slow one. Over the prerendered landing
// page (landing.html) that can be longer: there is something to read, which
// the loader would take away.
const container = document.getElementById('root')!
const AUTH_WAIT_MS = container.hasChildNodes() ? 3000 : 200
const knowUser = Promise.race([
  queryClient.prefetchQuery(authQueries.me()),
  new Promise((resolve) => setTimeout(resolve, AUTH_WAIT_MS)),
])

trackKeyboardInset()
if (import.meta.env.PROD) {
  startPwaInstall()
  registerServiceWorker()
}

const root = createRoot(container)
// As a transition the first render is done in short steps, between which the
// page answers a tap, instead of in one that blocks a phone for a second.
void knowUser.then(() =>
  startTransition(() =>
    root.render(
      <StrictMode>
        <PersistQueryClientProvider
          client={queryClient}
          persistOptions={{
            persister: queryPersister,
            maxAge: PERSIST_MAX_AGE_MS,
            buster: __APP_VERSION__,
            dehydrateOptions: {
              shouldDehydrateQuery: (query) =>
                query.state.status === 'success' && isPersistedQuery(query.queryKey),
            },
          }}
          onSuccess={() => void checkRestoredOwner(queryClient)}
        >
          <MantineProvider
            theme={theme}
            defaultColorScheme="auto"
            cssVariablesResolver={cssVariablesResolver}
          >
            <Suspense fallback={null}>
              <Toasts />
            </Suspense>
            <ErrorBoundary>
              <RouterProvider router={router} />
            </ErrorBoundary>
          </MantineProvider>
        </PersistQueryClientProvider>
      </StrictMode>,
    ),
  ),
)
