import { drawnIcon } from './drawnIcon'

/** The six positions and connecting throws from the Go Juggle mark. */
export const GoJuggleIcon = drawnIcon('GoJuggleIcon', (color) => (
  <>
    <path d="M77 182 L107 200 M128 187 V69" />
    <circle cx="128" cy="44" r="22" />
    <circle cx="56" cy="170" r="22" />
    <circle cx="128" cy="212" r="22" />
    <g fill={color} stroke="none">
      <circle cx="56" cy="86" r="28" />
      <circle cx="200" cy="86" r="28" />
      <circle cx="200" cy="170" r="28" />
    </g>
  </>
))
