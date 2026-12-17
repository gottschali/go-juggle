import { Stack, Text, TextInput } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { patternApps } from '../appRegistry'
import { siteswapQueries } from '../api/siteswap'
import { describeFeatures, featuresOf, unsupportedFeatures } from '../lib/patternFeatures'
import { PatternSupportMatrix } from './PatternSupportMatrix'
import { PatternValidityIcon } from './PatternValidityIcon'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'
import { withExample } from '../lib/translationText'

interface Props {
  value: string
  onChange: (value: string) => void
  label?: string
  /**
   * The registry id of the app the input belongs to. A valid pattern in a
   * notation that app does not handle (sync, say) is an error, saying which
   * kinds it does handle.
   */
  appId?: string
  /**
   * What takes the pattern, when that is one of the app's tools rather than
   * the whole app: the error names it ("Slide async/sync does not handle
   * passing"), not the app, whose other tools may handle the pattern.
   */
  toolLabel?: string
}

// TODO: add an option to jump to the sitewap info panel on click of the right section icon, if valid.
export function SiteswapPatternInput({
  value,
  onChange,
  label = i18next.t('common.siteswapPattern'),
  appId,
  toolLabel,
}: Props) {
  const { t } = useTranslation()
  const [debouncedValue] = useDebouncedValue(value, 350)

  const { data } = useQuery({
    // Share the cache with SiteswapInfoPanel which uses the same key.
    ...siteswapQueries.info(debouncedValue.trim()),
    enabled: debouncedValue.trim().length > 0,
  })

  const app = appId ? patternApps.find((candidate) => candidate.id === appId) : undefined
  const needed = data?.valid ? featuresOf(data) : []
  const unsupported = app?.pattern ? unsupportedFeatures(needed, app.pattern.supports) : []

  const rightSection = data ? (
    <PatternValidityIcon
      valid={Boolean(data.valid)}
      error={data.error}
      notations={describeFeatures(needed)}
    />
  ) : null

  return (
    <TextInput
      label={label}
      placeholder={withExample('531, 97531')}
      value={value}
      onChange={(e) => onChange(e.currentTarget.value)}
      rightSection={rightSection}
      rightSectionWidth={32}
      error={
        app?.pattern && unsupported.length > 0 ? (
          <Stack gap={4}>
            <Text size="xs" c="inherit">
              {t('siteswap.labelNotHandle', {
                label: toolLabel ?? app.label,
                unsupported: describeFeatures(unsupported),
                supported: describeFeatures(app.pattern.supports),
              })}
            </Text>
            <PatternSupportMatrix supports={app.pattern.supports} needed={needed} />
          </Stack>
        ) : undefined
      }
    />
  )
}
