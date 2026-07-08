import '@mantine/core/styles.css'
import 'mantine-datatable/styles.layer.css'
import { MantineProvider } from '@mantine/core'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider, createBrowserRouter } from 'react-router-dom'
import App from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import { RouterErrorPage } from './components/RouterErrorPage'
import { SiteswapDiagramPanel } from './components/SiteswapDiagramPanel'
import { SiteswapGeneratorPanel } from './components/SiteswapGeneratorPanel'
import { SiteswapGraphPanel } from './components/SiteswapGraphPanel'
import { SiteswapInfoPanel } from './components/SiteswapInfoPanel'
import { SiteswapMatrixPanel } from './components/SiteswapMatrixPanel'
import './index.css'
import { Dashboard } from './pages/Dashboard'
import { MiniAppPage } from './pages/MiniAppPage'
import { PlaceholderPanel } from './components/PlaceholderPanel'
import { PlzSiteswapsPanel } from './components/PlzSiteswapsPanel'
import { SiteswapExplorerPanel } from './components/SiteswapExplorerPanel'
import { SiteswapTrainerPanel } from './components/SiteswapTrainerPanel'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
    },
  },
})

const baseUrl = import.meta.env.BASE_URL
const routerBasename = baseUrl === '/' ? '/' : baseUrl.replace(/\/$/, '')

const router = createBrowserRouter(
  [
    {
      path: '/',
      element: <App />,
      errorElement: <RouterErrorPage />,
      children: [
        { index: true, element: <Dashboard /> },
        {
          path: 'apps/graph',
          element: (
            <MiniAppPage
              title="Siteswap Graph"
              description="Render the full state graph for a props/height configuration."
            >
              <SiteswapGraphPanel />
            </MiniAppPage>
          ),
        },
        {
          path: 'apps/diagram',
          element: (
            <MiniAppPage
              title="Siteswap Diagram"
              description="Explore the state-transition diagram: highlight a siteswap's path or walk the corridors to discover patterns."
            >
              <SiteswapDiagramPanel />
            </MiniAppPage>
          ),
        },
        {
          path: 'apps/info',
          element: (
            <MiniAppPage
              title="Siteswap Info"
              description="Analyze siteswap patterns with the /api/v1/info endpoint."
            >
              <SiteswapInfoPanel />
            </MiniAppPage>
          ),
        },
        {
          path: 'apps/generator',
          element: (
            <MiniAppPage
              title="Siteswap Generator"
              description="Generate siteswap patterns with the /api/v1/generate endpoint."
            >
              <SiteswapGeneratorPanel />
            </MiniAppPage>
          ),
        },
        {
          path: 'apps/matrix',
          element: (
            <MiniAppPage
              title="Siteswap Matrix"
              description="Pick a pattern by highlighting one cell per column (Probert's matrix)."
            >
              <SiteswapMatrixPanel />
            </MiniAppPage>
          ),
        },
        {
          path: 'apps/explorer',
          element: (
            <MiniAppPage
              title="Siteswap Explorer"
              description="Build new patterns by swapping landing sites, derive any target, and map the pattern graph."
            >
              <SiteswapExplorerPanel />
            </MiniAppPage>
          ),
        },
        {
          path: 'apps/trainer',
          element: (
            <MiniAppPage
              title="Siteswap Trainer"
              description="Practise a pattern as a sliding reel of throws with adjustable tempo and an optional metronome."
            >
              <SiteswapTrainerPanel />
            </MiniAppPage>
          ),
        },
        {
          path: 'apps/audio',
          element: (
            <MiniAppPage
              title="Audio Counter"
              description="Integration placeholder for the audio counter project."
            >
              <PlaceholderPanel status="Audio counter integration pending." />
            </MiniAppPage>
          ),
        },
        {
          // intentionally not in appRegistry: reachable by URL only,
          // no dashboard card or nav entry
          path: 'apps/plz',
          element: (
            <MiniAppPage
              title="PLZ Siteswaps"
              description="Swiss postal codes that are valid siteswaps. Collect them all!"
            >
              <PlzSiteswapsPanel />
            </MiniAppPage>
          ),
        },
        {
          path: 'apps/cards',
          element: (
            <MiniAppPage
              title="Juggling Cards"
              description="Demo placeholder for the cards view."
            >
              <PlaceholderPanel status="Juggling cards demo coming soon." />
            </MiniAppPage>
          ),
        },
      ],
    },
  ],
  { basename: routerBasename },
)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <MantineProvider defaultColorScheme="auto">
        <ErrorBoundary>
          <RouterProvider router={router} />
        </ErrorBoundary>
      </MantineProvider>
    </QueryClientProvider>
  </StrictMode>,
)
