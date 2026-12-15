import { MODIFIERS, MOVES } from '@gojuggle/animator-presets'

/** The library's moves, then the modifiers, as the grid shows them. */
export const LIBRARY_TILES: {
  id: string
  label: string
  note: string
  kind: 'move' | 'modifier'
}[] = [
  ...Object.entries(MOVES).map(([id, m]) => ({
    id,
    label: m.label,
    note: m.note ?? '',
    kind: 'move' as const,
  })),
  ...Object.entries(MODIFIERS).map(([id, m]) => ({
    id,
    label: m.label,
    note: m.note,
    kind: 'modifier' as const,
  })),
]
