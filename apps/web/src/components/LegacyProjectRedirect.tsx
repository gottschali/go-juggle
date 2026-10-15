import { Navigate, useParams } from 'react-router-dom'
import { listHref } from '../lib/routes'

/**
 * Projects became trick lists, keeping their ids (migration 00026), so
 * old /apps/projects links and bookmarks land on the list the project
 * turned into.
 */
export function LegacyProjectRedirect() {
  const { projectId } = useParams()
  return <Navigate to={projectId ? listHref(projectId) : '/apps/lists'} replace />
}
