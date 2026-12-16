import { PrivateIcon } from '../icons'
import { StatusMark } from './StatusMark'
import { useTranslation } from 'react-i18next'

/** Marks something only its owner can see: a private list, the user's own notes on a trick. */
export function PrivateMark({ tooltip }: { tooltip?: string }) {
  const { t } = useTranslation()
  return (
    <StatusMark icon={PrivateIcon} tooltip={tooltip}>
      {t('shared.private', 'Private')}
    </StatusMark>
  )
}
