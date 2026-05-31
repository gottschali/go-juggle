import ky from 'ky'

export const apiBase = (import.meta.env.VITE_API_BASE ?? '/api/v1').replace(/\/+$/, '')
export const apiOrigin = apiBase.replace(/\/api\/v1$/, '')
export const apiDocsUrl = `${apiBase}/docs`
export const legacyGeneratorUrl = `${apiOrigin}/generate`

export const apiClient = ky.create({
  prefixUrl: apiBase,
  retry: 1,
})

export const apiUrl = (path: string) => `${apiBase}/${path.replace(/^\/+/, '')}`
