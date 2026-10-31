import { lazy } from 'react'

/**
 * The toasts' container, imported on demand: toasts are not needed for the
 * first paint, so @mantine/notifications stays out of the entry chunk. Here
 * rather than in main.tsx, which has no exports (react-refresh).
 */
export const Toasts = lazy(() => import('./Toasts'))
