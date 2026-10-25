import { useRouteError } from 'react-router-dom'
import { JugglingErrorPage } from './JugglingErrorPage'

/** The router's error element: whatever a route threw, on the error page. */
export function RouterErrorPage() {
  return <JugglingErrorPage error={useRouteError()} />
}
