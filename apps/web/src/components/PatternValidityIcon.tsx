import { Tooltip } from '@mantine/core'
import { InvalidIcon, ValidIcon } from '../icons'
import { invalidColor, themeVar, validColor } from '../colors'
import { useTranslation } from 'react-i18next'

interface PatternValidityIconProps {
  valid: boolean
  /** Shown in the tooltip when invalid. */
  error?: string | null
}

/**
 * Green check / orange warning indicator for a siteswap pattern input's
 * right section.
 */
export function PatternValidityIcon({ valid, error }: PatternValidityIconProps) {
  const { t } = useTranslation()
  if (valid) {
    return (
      <ValidIcon size={20} color={themeVar(validColor)} aria-label={t('siteswap.validSiteswap')} />
    )
  }
  return (
    <Tooltip label={error ?? t('siteswap.invalidSiteswap')} withArrow color={invalidColor}>
      <InvalidIcon
        size={20}
        color={themeVar(invalidColor)}
        aria-label={t('siteswap.invalidSiteswap')}
        style={{ cursor: 'default' }}
      />
    </Tooltip>
  )
}
