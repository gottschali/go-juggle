import { useIsMobile } from './useIsMobile'

/**
 * The size of a picker beside a log's value (PropPicker): a finger's worth
 * on a phone. The log form sizes its value input and button by it too.
 */
export function usePickerSize(): 'sm' | 'md' {
  return useIsMobile() ? 'md' : 'sm'
}
