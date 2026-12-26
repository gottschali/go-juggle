import './i18n'
import { MantineProvider } from '@mantine/core'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom'
import i18next from 'i18next'
import { apps, siteswapToolsOverview, type AppMeta } from './appRegistry'
import { cssVariablesResolver } from './colors'
import { JugglingLoader } from './components/JugglingLoader'
import { LandingPage } from './components/landing/LandingPage'
import { PrerenderedShell } from './components/landing/PrerenderedShell'
import { textPages } from './pages/lazyPages'
import { MiniAppPage } from './pages/MiniAppPage'
import { UrlStateProvider } from './lib/urlStateProvider'
import { theme } from './theme'

/** A page's first screen, which the build writes into a file of its own. */
interface PrerenderedPage {
  /** The file, from the build's folder. The server picks it by the page's path (router.go). */
  file: string
  html: string
  /** The page's own code, as `load` imports it, to fetch along with the app. */
  load?: () => Promise<unknown>
}

/**
 * The page in the shell. Its links work before the app runs. Buttons and fields
 * would not, and what was typed would be gone once the app draws over them, so
 * they take no input yet.
 */
function render(path: string, page: ReactNode, above?: AppMeta) {
  const base = import.meta.env.BASE_URL
  return renderToStaticMarkup(
    <MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver}>
      <StaticRouter basename={base} location={base + path.slice(1)}>
        <UrlStateProvider>
          <PrerenderedShell above={above}>{page}</PrerenderedShell>
        </UrlStateProvider>
      </StaticRouter>
    </MantineProvider>,
  )
    .replaceAll(/<(button|input|textarea)\b/g, '<$1 inert')
    .replaceAll(/<(input|textarea)\b/g, '<$1 readonly')
}

const loader = <JugglingLoader message={i18next.t('common.loading')} />

/**
 * What an app's own page and its views show first, and the pages below it.
 * `content` is the app itself, where that is only text.
 */
function prerenderApp(app: AppMeta, content: ReactNode = loader): PrerenderedPage[] {
  const { load } = app
  const own = render(app.to, <MiniAppPage app={app}>{content}</MiniAppPage>)
  const below = `${app.to}/sub`
  return [
    ...[app.to, ...(app.viewRoutes ?? []).map((view) => `${app.to}/${view}`)].map((path) => ({
      file: `pages${path}.html`,
      html: own,
      load,
    })),
    ...(app.subRoutes
      ? [
          {
            file: `pages${below}.html`,
            html: render(below, <MiniAppPage app={app}>{loader}</MiniAppPage>, app),
            load,
          },
        ]
      : []),
  ]
}

/**
 * The pages as HTML, for a visit to paint before the app has loaded
 * (vite/startup.ts writes them). The app then draws over it: nothing here is
 * hydrated. `index.html`, for every page without a file, is the empty shell.
 */
export async function prerenderPages(): Promise<PrerenderedPage[]> {
  const pages: PrerenderedPage[] = [
    { file: 'index.html', html: render('/', loader) },
    {
      file: 'landing.html',
      html: render('/', <LandingPage />),
      load: () => import('./components/landing/LandingContent'),
    },
  ]
  for (const [path, load] of Object.entries(textPages)) {
    const { default: Page } = await load()
    pages.push({ file: `pages${path}.html`, html: render(path, <Page />), load })
  }
  const { default: SiteswapTools } = await siteswapToolsOverview.load!()
  pages.push(...prerenderApp(siteswapToolsOverview, <SiteswapTools />))
  for (const app of apps) if (!app.fullBleed) pages.push(...prerenderApp(app))
  return pages
}
