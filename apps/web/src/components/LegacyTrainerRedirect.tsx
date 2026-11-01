import { Navigate, useLocation } from 'react-router-dom'

/** The Siteswap Trainer became the pattern mode of the Siteswap Game; its old links keep their pattern. */
export function LegacyTrainerRedirect() {
  const { search } = useLocation()
  return <Navigate to={`/apps/game${search}`} replace />
}
