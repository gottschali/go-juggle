import { useMediaQuery } from '@mantine/hooks'
import { media } from '../breakpoints'

/**
 * Whether the device is used by touch. Read on the first render (the app has
 * no server rendering), so nothing is rendered twice for it.
 */
export const useCoarsePointer = () =>
  useMediaQuery(media.coarsePointer, false, { getInitialValueInEffect: false })
