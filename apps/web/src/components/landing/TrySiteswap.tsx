import { Box, Button, Group, Stack, Text } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AsyncIcon,
  MultiplexIcon,
  PassingIcon,
  PolyrhythmIcon,
  SiteswapInfoIcon,
  SyncIcon,
} from '../../icons'
import { siteswapInfoHref } from '../../lib/routes'
import { PatternPreview } from '../PatternPreview'
import { SiteswapPatternInput } from '../SiteswapPatternInput'
import { useTranslation } from 'react-i18next'

/** One pattern in each notation Go Juggle reads, to try with a click. */
const examples = [
  { pattern: '531', notation: 'siteswap.info.vanillaNotation', Icon: AsyncIcon },
  { pattern: '(6x,4)*', notation: 'common.sync', Icon: SyncIcon },
  { pattern: '[43]14', notation: 'common.multiplex', Icon: MultiplexIcon },
  { pattern: '<3p|3p>', notation: 'siteswap.info.passing', Icon: PassingIcon },
  { pattern: '({4,4,4},{6,6})', notation: 'siteswap.info.polyrhythm', Icon: PolyrhythmIcon },
] as const

/**
 * The start page's way in: a siteswap to type, which opens its Siteswap Info
 * page, an example in each notation to fill it with, and the pattern juggled
 * beside it.
 */
export function TrySiteswap() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [pattern, setPattern] = useState('531')
  const [shown] = useDebouncedValue(pattern.trim(), 350)
  return (
    <Group align="center" gap="lg">
      <Stack gap="xs" flex={1} miw={240} maw={480}>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            const trimmed = pattern.trim()
            navigate(trimmed ? siteswapInfoHref(trimmed) : '/apps/info')
          }}
        >
          <Group align="flex-end" gap="sm" wrap="nowrap">
            <Box flex={1}>
              <SiteswapPatternInput
                label={t('landing.trySiteswap')}
                value={pattern}
                onChange={setPattern}
              />
            </Box>
            <Button type="submit" size="md" leftSection={<SiteswapInfoIcon />} mb={1}>
              {t('landing.info')}
            </Button>
          </Group>
        </form>
        <Group gap={6}>
          {examples.map((example) => (
            <Button
              key={example.pattern}
              size="compact-sm"
              variant={pattern.trim() === example.pattern ? 'light' : 'default'}
              aria-pressed={pattern.trim() === example.pattern}
              leftSection={<example.Icon size={14} />}
              onClick={() => setPattern(example.pattern)}
            >
              <Text span ff="monospace" size="sm" inherit>
                {example.pattern}
              </Text>
              <Text span c="dimmed" size="xs" ml={6}>
                {t(example.notation)}
              </Text>
            </Button>
          ))}
        </Group>
      </Stack>
      {/* Below the field on a phone, centred there. */}
      {shown ? (
        <Box mx={{ base: 'auto', sm: 0 }}>
          <PatternPreview pattern={shown} size={140} />
        </Box>
      ) : null}
    </Group>
  )
}
