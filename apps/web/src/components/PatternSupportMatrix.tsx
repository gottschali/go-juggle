import { Group, Stack, Text } from '@mantine/core'
import { invalidColor, themeVar, validColor } from '../colors'
import { SupportedIcon, UnsupportedIcon } from '../icons'
import { PATTERN_FEATURES, type PatternFeature } from '../lib/patternFeatures'
import { useTranslation } from 'react-i18next'

interface PatternSupportMatrixProps {
  /** The kinds of notation the app handles; plain async patterns always are. */
  supports: readonly PatternFeature[]
  /** The kinds the pattern at hand is written in, marked in the list. */
  needed?: readonly PatternFeature[]
}

/**
 * Which kinds of siteswap notation an app handles, a check or a cross each.
 * Shown beside an input's error saying the app can't take the pattern, and
 * wherever the apps are compared.
 */
export function PatternSupportMatrix({ supports, needed = [] }: PatternSupportMatrixProps) {
  const { t } = useTranslation()
  return (
    <Stack gap={2} component="ul" m={0} p={0} style={{ listStyle: 'none' }}>
      {PATTERN_FEATURES.map(({ id, label, example }) => {
        const ok = supports.includes(id)
        const Icon = ok ? SupportedIcon : UnsupportedIcon
        return (
          <Group component="li" key={id} gap="xs" wrap="nowrap">
            <Icon
              size={14}
              color={themeVar(ok ? validColor : invalidColor)}
              aria-label={
                ok ? t('ui.supported', 'Supported') : t('shared.notSupported', 'Not supported')
              }
            />
            <Text size="xs" fw={needed.includes(id) ? 700 : undefined}>
              {label}
            </Text>
            <Text size="xs" c="dimmed" ff="monospace">
              {example}
            </Text>
          </Group>
        )
      })}
    </Stack>
  )
}
