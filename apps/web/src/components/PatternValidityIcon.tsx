import { Tooltip } from '@mantine/core'
import { InvalidIcon, ValidIcon } from '../icons'
import { invalidColor, themeVar, validColor } from '../colors'
import { useTranslation } from 'react-i18next'

interface PatternValidityIconProps {
  valid: boolean
  /** Shown in the tooltip when invalid. */
  error?: string | null
  /**
   * The notations a valid pattern is written in beyond plain async ("sync
   * and multiplex"), named in a tooltip on the check; none for a plain one.
   */
  notations?: string
}

/**
 * Green check / orange warning indicator for a siteswap pattern input's
 * right section.
 */
export function PatternValidityIcon({ valid, error, notations }: PatternValidityIconProps) {
  const { t } = useTranslation()
  if (valid && notations) {
    const label = t('siteswap.validSiteswapIn', { notations })
    return (
      <Tooltip label={label} withArrow>
        <ValidIcon
          size={20}
          color={themeVar(validColor)}
          aria-label={label}
          style={{ cursor: 'default' }}
        />
      </Tooltip>
    )
  }
  if (valid) {
    return (
      <ValidIcon size={20} color={themeVar(validColor)} aria-label={t('siteswap.validSiteswap')} />
    )
  }
  return (
    <Tooltip label={error ?? t('common.invalidSiteswap')} withArrow color={invalidColor}>
      <InvalidIcon
        size={20}
        color={themeVar(invalidColor)}
        aria-label={t('common.invalidSiteswap')}
        style={{ cursor: 'default' }}
      />
    </Tooltip>
  )
}
