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
      <ValidIcon
        size={20}
        color={themeVar(validColor)}
        aria-label={t('ui.validSiteswap', 'Valid siteswap')}
      />
    )
  }
  return (
    <Tooltip
      label={error ?? t('ui.invalidSiteswap2', 'Invalid siteswap')}
      withArrow
      color={invalidColor}
    >
      <InvalidIcon
        size={20}
        color={themeVar(invalidColor)}
        aria-label={t('ui.invalidSiteswap2', 'Invalid siteswap')}
        style={{ cursor: 'default' }}
      />
    </Tooltip>
  )
}
