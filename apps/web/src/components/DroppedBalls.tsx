import { useState, type CSSProperties } from 'react'
import classes from './DroppedBalls.module.css'

/** Where each ball was in the air (relative to where it comes to rest) and where it rests, in px. */
const BALLS = [
  { fromX: 60, fromY: -120, restX: 36, delay: 0 },
  { fromX: 0, fromY: -140, restX: 112, delay: 0.12 },
  { fromX: -60, fromY: -110, restX: 182, delay: 0.24 },
]

/**
 * The juggler with the loading animation's three balls lying at their
 * feet, for the error and not-found pages: the balls fall when the page
 * opens, and again on a click. Decorative only, so hidden from assistive
 * technology.
 */
export function DroppedBalls() {
  const [toss, setToss] = useState(0)
  return (
    <div className={classes.stage} aria-hidden="true" onClick={() => setToss((n) => n + 1)}>
      {/* i18next-instrument-ignore-next-line */}
      <div className={classes.juggler}>(╯°_°)╯</div>
      <div className={classes.floor} />
      {BALLS.map((ball, i) => (
        <div
          // A new key restarts the animation.
          key={`${i}-${toss}`}
          className={classes.ball}
          style={
            {
              '--from-x': `${ball.fromX}px`,
              '--from-y': `${ball.fromY}px`,
              '--rest-x': `${ball.restX}px`,
              '--delay': `${ball.delay}s`,
            } as CSSProperties
          }
        >
          <span />
        </div>
      ))}
    </div>
  )
}
