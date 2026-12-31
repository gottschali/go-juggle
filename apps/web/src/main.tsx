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
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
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
  importLandingContent,
  loadOnce,
  NotFoundPage,
  ProfilePage,
  PublicProfilePage,
  SharedAchievementPage,
  textPages,
  OpenJifPage,
  PairPage,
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
import { keepPersistedQueries, restorePersistedQueries } from './lib/persistedQueries'
import { startPracticeOutbox } from './lib/outbox/setup'
import { ensureSession } from './lib/session'

const queryClient = new QueryClient({
  mutationCache: new MutationCache({
    // A write of the user's own data starts a guest first when signed out.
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
const pageApps = [siteswapToolsOverview, ...apps, ...devApps]
const appRoutes = pageApps.flatMap((app) => {
  const path = app.to.replace(/^\//, '')
  const Page = lazy(() => loadOnce(app.load!))
  const element = app.fullBleed ? (
    <Page />
  ) : (
    <MiniAppPage app={app}>
      <Page />
    </MiniAppPage>
  )
  const below = [...(app.subRoutes ?? []), ...(app.viewRoutes ?? [])]
  return [path, ...below.map((sub) => `${path}/${sub}`)].map((p) => ({
    path: p,
    element,
  }))
})

// Made with the first render, not on import: it looks for the page to show at once.
const makeRouter = () =>
  createBrowserRouter(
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
          { path: 'open-jif', element: <OpenJifPage /> },
          { path: 'pair', element: <PairPage /> },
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
    {
      basename: routerBasename,
      // With this the router leaves the first page where it is scrolled to
      // (PageScroll.tsx), except that it goes to a link's #section.
      hydrationData: window.location.hash ? undefined : {},
    },
  )

// Earlier builds left a WASM module cache (~7 MB) per version behind.
void clearOldWasmCaches()

// A page that stayed open across a deploy may ask for code the server no
// longer has: reload into the deployed version.
reloadOnMissingChunk()

// Every page reads who is signed in, and the home page shows only a loader
// until it knows. index.html preloads the answer, so it is usually here by
// now: render once it is, so the first render is the page itself, but wait
// no longer than WAIT_MS for a slow one. Over a prerendered page
// (prerender.tsx) that can be longer: there is something to read, which the
// loader would take away.
const container = document.getElementById('root')!
const prerendered = 'page' in container.dataset
const WAIT_MS = prerendered ? 3000 : 200
// The reads saved on this device come first too, so a page shows them at once
// and is not rendered again for them. That takes a few milliseconds, unless
// the browser's storage hangs.
const RESTORE_WAIT_MS = 1000
const within = (ms: number, work: Promise<unknown>) =>
  Promise.race([work.catch(() => {}), new Promise((resolve) => setTimeout(resolve, ms))])
const loadPage = async () => {
  const base = routerBasename.replace(/\/$/, '')
  const path = window.location.pathname.slice(base.length).replace(/\/$/, '')
  const app = pageApps.find(({ to }) => path === to || path.startsWith(`${to}/`))
  await loadOnce<unknown>(
    app?.load ?? textPages[path as keyof typeof textPages] ?? importLandingContent,
  )
}
const ready = Promise.all([
  within(WAIT_MS, queryClient.prefetchQuery(authQueries.me())),
  within(RESTORE_WAIT_MS, restorePersistedQueries(queryClient)),
  // The page's own code, already on its way (vite/startup.ts), so that it is
  // rendered with the rest instead of after it.
  prerendered && within(WAIT_MS, loadPage()),
])

trackKeyboardInset()
if (import.meta.env.PROD) {
  startPwaInstall()
  registerServiceWorker()
}

const root = createRoot(container)
// As a transition the first render is done in short steps, between which the
// page answers a tap, instead of in one that blocks a phone for a second.
void ready.then(() => {
  const router = makeRouter()
  startTransition(() =>
    root.render(
      <StrictMode>
        <QueryClientProvider client={queryClient}>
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
        </QueryClientProvider>
      </StrictMode>,
    ),
  )
})
