import ky from 'ky'

export const apiBase = (import.meta.env.VITE_API_BASE ?? '/api/v1').replace(/\/+$/, '')
export const apiDocsUrl = `${apiBase}/docs`

export const apiClient = ky.create({
  prefixUrl: apiBase,
  retry: 1,
  // The trick library's session cookie needs to ride along on every
  // request; nothing else under apiClient sends cookies today.
  credentials: 'include',
})

export const apiUrl = (path: string) => `${apiBase}/${path.replace(/^\/+/, '')}`
