import { useEffect, useRef, useState, type FocusEvent, type PointerEvent } from 'react'

/**
 * Whether what an element shows on hover is open: once a mouse has rested on
 * it for `delay`, or the keyboard has moved to it. A finger opens nothing.
 */
export function useHoverOpen(delay: number) {
  const [opened, setOpened] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const hover = (event: PointerEvent, next: boolean) => {
    if (event.pointerType !== 'mouse') return
    clearTimeout(timer.current)
    if (next) timer.current = setTimeout(() => setOpened(true), delay)
    else setOpened(false)
  }
  const handlers = {
    onPointerEnter: (event: PointerEvent) => hover(event, true),
    onPointerLeave: (event: PointerEvent) => hover(event, false),
    onFocus: (event: FocusEvent<HTMLElement>) => {
      if (event.currentTarget.matches(':focus-visible')) setOpened(true)
    },
    onBlur: () => setOpened(false),
  }
  return { opened, setOpened, handlers }
}
