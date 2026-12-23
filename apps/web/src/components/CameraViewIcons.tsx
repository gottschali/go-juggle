import { forwardRef, useId } from 'react'
import type { Icon, IconProps } from '../icons'
import { drawnIcon } from './drawnIcon'

/**
 * A camera view's icon: what the camera sees (the juggler from the front or
 * the side, an eye for the juggler's own view, a bird above, a bug below)
 * with a filled video camera in the corner, so every view reads as a view and
 * they tell apart by their subject. Takes a Phosphor icon's props.
 */
export function cameraViewIcon(name: string, Subject: Icon, Camera: Icon): Icon {
  const icon = forwardRef<SVGSVGElement, IconProps>(function CameraViewIcon(
    { size = '1em', color = 'currentColor', weight = 'regular', mirrored, children, ...rest },
    ref,
  ) {
    const gap = useId()
    return (
      <svg
        ref={ref}
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 256 256"
        width={size}
        height={size}
        fill={color}
        transform={mirrored ? 'scale(-1, 1)' : undefined}
        {...rest}
      >
        {children}
        {/* the subject stops short of the camera, a gap around it */}
        <clipPath id={gap}>
          <path
            clipRule="evenodd"
            d="M0 0H256V256H0Z M158 154H244A20 20 0 0 1 264 174V226A20 20 0 0 1 244 246H158A20 20 0 0 1 138 226V174A20 20 0 0 1 158 154Z"
          />
        </clipPath>
        <g clipPath={`url(#${gap})`}>
          <Subject size={204} weight={weight} color={color} />
        </g>
        <Camera x={144} y={144} size={112} weight="fill" color={color} />
      </svg>
    )
  })
  icon.displayName = name
  return icon
}

/** A juggler seen from the front: the front view's subject, a stick figure like the side view's. */
export const FrontFigureIcon = drawnIcon('FrontFigureIcon', () => (
  <>
    <circle cx="112" cy="52" r="28" />
    <path d="M112 80 V156 L80 232 M112 156 L144 232" />
    <path d="M56 152 L112 104 L168 152" />
  </>
))

/** A juggler seen from the side, facing right: the side view's subject, which Phosphor lacks. */
export const SideFigureIcon = drawnIcon('SideFigureIcon', () => (
  <>
    <circle cx="112" cy="52" r="28" />
    <path d="M112 80 V156 L96 232 M112 156 L132 232" />
    {/* the arm forward, as for a catch */}
    <path d="M112 104 L140 148 L188 136" />
  </>
))
