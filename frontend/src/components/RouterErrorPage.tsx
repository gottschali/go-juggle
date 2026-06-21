import { useRouteError } from 'react-router-dom';
import { JugglingErrorPage } from './JugglingErrorPage';

export function RouterErrorPage() {
  const routeError = useRouteError();
  const err = routeError instanceof Error ? routeError : undefined;
  return <JugglingErrorPage error={err} />;
}
