import { useLocalStorage } from '@mantine/hooks'
import type { FigureStyle } from '@gojuggle/animator-three'

/** The rigged model the animators draw the juggler with, served from `public/`. */
export const AVATAR_URL = '/models/mannequin.glb'

export const FIGURE_OPTIONS: { value: FigureStyle; label: string }[] = [
  { value: 'avatar', label: 'Avatar' },
  { value: 'stick', label: 'Stick figure' },
]

/**
 * Which figure the animators draw, kept in the browser: it is a taste, not
 * part of a pattern's settings. The avatar is the larger download, so it is
 * only fetched while it is the choice.
 */
export function useFigureStyle() {
  return useLocalStorage<FigureStyle>({
    key: 'animator-figure',
    defaultValue: 'avatar',
    getInitialValueInEffect: false,
    deserialize: (v) => (v === 'stick' || v === 'avatar' ? v : 'avatar'),
  })
}
