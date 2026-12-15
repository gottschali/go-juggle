import { PrivateIcon } from '../icons'
import { StatusMark } from './StatusMark'

/** Marks something only its owner can see: a private list, the user's own notes on a trick. */
export function PrivateMark({ tooltip }: { tooltip?: string }) {
  return (
    <StatusMark icon={PrivateIcon} tooltip={tooltip}>
      Private
    </StatusMark>
  )
}
