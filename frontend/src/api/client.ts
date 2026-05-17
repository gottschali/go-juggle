import ky from 'ky'

export const apiBase = (import.meta.env.VITE_API_BASE ?? '/api/v1').replace(/\/+$/, '')
export const graphBase = (import.meta.env.VITE_GRAPH_BASE ?? '/graph').replace(/\/+$/, '')

export const apiClient = ky.create({
  prefixUrl: apiBase,
  retry: 1,
})
