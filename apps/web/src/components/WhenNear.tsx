import { Box, type BoxProps } from '@mantine/core'
import { useIntersection } from '@mantine/hooks'
import { startTransition, Suspense, useEffect, useState, type ReactNode } from 'react'
import { useKeyPressed } from '../hooks/useKeyPressed'

/**
 * Part of a long page, rendered (and its lazy code fetched) only as it
 * scrolls near, so what is on screen first doesn't wait for it, and a
 * visitor who never scrolls doesn't pay for it. A key press renders it too:
 * Tab and find in page reach only what is there. `height` is about its own,
 * held until it is there; `children` gets that room to go on holding it
 * while its data loads, so what is further down doesn't come near meanwhile.
 */
export function WhenNear({
  height,
  children,
}: {
  height: BoxProps['mih']
  children: (room: ReactNode) => ReactNode
}) {
  const { ref, entry } = useIntersection<HTMLDivElement>({ rootMargin: '200px' })
  const wanted = useKeyPressed() || entry?.isIntersecting
  const [shown, setShown] = useState(false)
  useEffect(() => {
    // A transition: input goes first, however long it takes to render.
    if (wanted) startTransition(() => setShown(true))
  }, [wanted])
  const room = <Box mih={height} />
  return <Box ref={ref}>{shown ? <Suspense fallback={room}>{children(room)}</Suspense> : room}</Box>
}
