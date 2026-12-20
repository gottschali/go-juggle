import { drawnIcon } from './drawnIcon'

/** The Firefox fox curling around a globe, drawn on the Phosphor grid. */
export const FirefoxIcon = drawnIcon('FirefoxIcon', (color) => (
  <>
    <path d="M158 39c45 13 74 47 74 90 0 56-46 103-104 103S24 187 24 131c0-33 17-64 45-83" />
    <path d="M214 79c4 17 2 35-5 51-14 34-48 53-78 43-21-7-30-28-22-46 16 3 28 0 37-9l17-19-34-22-6-30-20 22C88 65 77 57 69 43c-12 20-12 46 0 67" />
    <circle cx="116" cy="96" r="6" fill={color} stroke="none" />
  </>
))
