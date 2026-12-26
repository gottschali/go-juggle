import { Box } from '@mantine/core'
import { useTranslation } from 'react-i18next'
import { yesColor } from '../colors'
import { NoIcon, YesIcon } from '../icons'

/** Yes or no as a check or a cross, named for screen readers. */
export function YesNo({ value }: { value?: boolean }) {
  const { t } = useTranslation()
  const Mark = value ? YesIcon : NoIcon
  return (
    <Box
      c={value ? yesColor : 'dimmed'}
      role="img"
      aria-label={value ? t('common.yes') : t('common.no')}
      lh={0}
    >
      <Mark size={18} weight="bold" aria-hidden />
    </Box>
  )
}
