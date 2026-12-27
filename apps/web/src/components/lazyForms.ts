import { lazy } from 'react'

/**
 * The forms the header opens in a dialog, fetched when it opens: every page
 * has the header, few visits open one. Show them in a ModalSuspense. Here
 * rather than beside a component for react-refresh, as in lazyPages.ts.
 */
export const LoginForm = lazy(() => import('./LoginForm').then((m) => ({ default: m.LoginForm })))
export const UpgradeForm = lazy(() =>
  import('./UpgradeForm').then((m) => ({ default: m.UpgradeForm })),
)
export const MergeGuestForm = lazy(() =>
  import('./MergeGuestForm').then((m) => ({ default: m.MergeGuestForm })),
)
export const FeedbackForm = lazy(() =>
  import('./FeedbackForm').then((m) => ({ default: m.FeedbackForm })),
)
