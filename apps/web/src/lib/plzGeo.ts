import { queryOptions } from '@tanstack/react-query'
// Geography helpers for the PLZ Siteswaps page: distance filtering and the
// geo.admin.ch location search used by the "near a place" filter.

export interface LatLon {
  lat: number
  lon: number
}

const EARTH_RADIUS_KM = 6371

/** Great-circle distance between two WGS84 points in kilometers. */
export function haversineKm(a: LatLon, b: LatLon): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLon = toRad(b.lon - a.lon)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h))
}

/** Whether a point lies within radiusKm of center; false when coordinates are missing. */
export function withinRadius(
  point: { lat: number | null; lon: number | null },
  center: LatLon,
  radiusKm: number,
): boolean {
  if (point.lat === null || point.lon === null) return false
  return haversineKm({ lat: point.lat, lon: point.lon }, center) <= radiusKm
}

/** Search URL for Swiss place names on the federal geoportal (CORS-enabled). */
export function geoAdminSearchUrl(query: string): string {
  const params = new URLSearchParams({
    searchText: query,
    type: 'locations',
    sr: '4326',
    limit: '8',
  })
  return `https://api3.geo.admin.ch/rest/services/api/SearchServer?${params}`
}

export interface GeoLocation {
  label: string
  lat: number
  lon: number
}

/** Strip markup like the <b> tags geo.admin.ch puts in result labels. */
export function stripHtmlTags(s: string): string {
  return s.replace(/<[^>]*>/g, '').trim()
}

/** Parse a geo.admin.ch SearchServer response into plain locations. */
export function parseGeoAdminResults(json: unknown): GeoLocation[] {
  if (typeof json !== 'object' || json === null) return []
  const results = (json as { results?: unknown }).results
  if (!Array.isArray(results)) return []
  const locations: GeoLocation[] = []
  for (const result of results) {
    if (typeof result !== 'object' || result === null) continue
    const attrs = (result as { attrs?: unknown }).attrs
    if (typeof attrs !== 'object' || attrs === null) continue
    const { label, lat, lon } = attrs as { label?: unknown; lat?: unknown; lon?: unknown }
    if (typeof label !== 'string' || typeof lat !== 'number' || typeof lon !== 'number') continue
    locations.push({ label: stripHtmlTags(label), lat, lon })
  }
  return locations
}

/** Geocodes a Swiss place name through geo.admin.ch; an error is no matches. */
export async function searchLocations(query: string): Promise<GeoLocation[]> {
  const response = await fetch(geoAdminSearchUrl(query))
  if (!response.ok) return []
  return parseGeoAdminResults(await response.json())
}

export const geoAdminQueries = {
  locations: (query: string) =>
    queryOptions({
      queryKey: ['geoadmin-locations', query],
      queryFn: () => searchLocations(query),
    }),
}
