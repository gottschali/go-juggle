export function compareBy<T>(a: T, b: T, key: (item: T) => string | number | boolean): number {
  const va = key(a)
  const vb = key(b)
  if (typeof va === 'string' && typeof vb === 'string') return va.localeCompare(vb)
  return Number(va) - Number(vb)
}

export function applyDirection(order: number, direction: 'asc' | 'desc'): number {
  return direction === 'desc' ? -order : order
}
