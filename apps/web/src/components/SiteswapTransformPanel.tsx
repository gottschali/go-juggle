import { Alert, Group, Paper, SegmentedControl, Select, Stack, Text } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { siteswapQueries } from '../api/siteswap'
import { dangerColor } from '../colors'
import { RHYTHMS } from '../lib/polyrhythm'
import { useUrlState } from '../lib/urlState'
import { JugglingLoader } from './JugglingLoader'
import { SiteswapLink } from './SiteswapLink'
import { SiteswapPatternInput } from './SiteswapPatternInput'
import { SiteswapSlidePreview } from './SiteswapSlidePreview'
import { Term } from './Term'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'
import { countOf } from '../lib/noun'

type Tool = 'retime' | 'slide'

/** What each transformation does, said under its choice. */
const TOOL_HELP: Record<Tool, string> = {
  get retime() {
    return i18next.t('siteswap.transform.handsThrowsOrder')
  },
  get slide() {
    return i18next.t('siteswap.transform.handMovesBeat')
  },
}

/**
 * The Siteswap Transformations page: a pattern turned into others, onto a
 * polyrhythm's beats (re-time) or between async and sync (slide). Every
 * result links to Siteswap Info. Sliding also shows the ladders before and
 * after the change in hand timing.
 */
export default function SiteswapTransformPanel() {
  const { t } = useTranslation()
  // The address bar carries the settings, so a link, back or a reload keeps them.
  const [pattern, setPattern] = useUrlState('pattern', '(6x,2x)(4,6x)(4x,0)(6,4)')
  const [tool, setTool] = useUrlState('transformTool')
  const [rhythm, setRhythm] = useUrlState('rhythm', '4:3')
  const [debounced] = useDebouncedValue(pattern.trim(), 350)

  const query = useQuery({
    ...(tool === 'retime'
      ? siteswapQueries.retime(debounced, rhythm)
      : siteswapQueries.slide(debounced)),
    enabled: debounced.length > 0,
    retry: false,
  })
  const results = query.data?.siteswaps ?? []

  return (
    <Stack gap="md">
      <SiteswapPatternInput
        appId="transform"
        value={pattern}
        onChange={(v) => void setPattern(v)}
      />
      <Group align="flex-end" gap="md" wrap="wrap">
        <SegmentedControl
          aria-label={t('siteswap.transform.transformation')}
          value={tool}
          onChange={(value) => void setTool(value as Tool)}
          data={[
            { value: 'retime', label: t('siteswap.transform.reTime') },
            { value: 'slide', label: t('siteswap.transform.slideAsyncSync') },
          ]}
        />
        {tool === 'retime' ? (
          <Select
            label={
              <Term id="polyrhythm" link={false}>
                {t('common.rhythm')}
              </Term>
            }
            data={RHYTHMS}
            value={rhythm}
            onChange={(value) => value && void setRhythm(value)}
            allowDeselect={false}
            w={120}
          />
        ) : null}
      </Group>
      <Text size="sm" c="dimmed">
        {TOOL_HELP[tool]}
      </Text>

      {query.isFetching ? <JugglingLoader message={t('siteswap.transform.transforming')} /> : null}
      {query.isError ? (
        <Alert color={dangerColor} title={t('siteswap.transform.noPatterns')}>
          {query.error.message}
        </Alert>
      ) : null}
      {query.isSuccess ? (
        <Paper p="sm">
          <Stack gap="xs">
            <Text size="sm" c="dimmed">
              {countOf('pattern', results.length)}
            </Text>
            {results.map((s) => (
              <SiteswapLink key={s.notation} pattern={s.notation} />
            ))}
          </Stack>
        </Paper>
      ) : null}
      {tool === 'slide' && (query.isSuccess || query.isError) ? (
        <SiteswapSlidePreview
          key={debounced}
          pattern={debounced}
          failed={query.isError}
          results={results}
        />
      ) : null}
    </Stack>
  )
}
