import './i18n'
import { MantineProvider } from '@mantine/core'
import { renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom'
import { cssVariablesResolver } from './colors'
import { PrerenderedShell } from './components/landing/PrerenderedShell'
import { theme } from './theme'

/**
 * The landing page as HTML, which the build writes into landing.html
 * (vite.config.ts) for a first visit to paint before the app has loaded.
 * The app then draws over it: nothing here is hydrated.
 */
export const prerenderLandingPage = () =>
  renderToStaticMarkup(
    <MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver}>
      <StaticRouter basename={import.meta.env.BASE_URL} location={import.meta.env.BASE_URL}>
        <PrerenderedShell />
      </StaticRouter>
    </MantineProvider>,
  )
