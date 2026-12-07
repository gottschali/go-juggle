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

type Tool = 'retime' | 'slide'

/** What each transformation does, said under its choice. */
const TOOL_HELP: Record<Tool, string> = {
  retime:
    "Each hand's throws, in order and without the empty beats, move onto the rhythm's beats; the values are worked out afresh. Every way of lining the hands up that still lands each throw after it is made is listed.",
  slide:
    'One hand moves a beat: an async pattern becomes sync, from either of its starts, and a sync pattern async, either hand moved.',
}

/**
 * The Siteswap Transformations page: a pattern turned into others, onto a
 * polyrhythm's beats (re-time) or between async and sync (slide). Every
 * result links to Siteswap Info. Sliding also shows the ladders before and
 * after the change in hand timing.
 */
export default function SiteswapTransformPanel() {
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
          aria-label="Transformation"
          value={tool}
          onChange={(value) => void setTool(value as Tool)}
          data={[
            { value: 'retime', label: 'Re-time' },
            { value: 'slide', label: 'Slide async/sync' },
          ]}
        />
        {tool === 'retime' ? (
          <Select
            label={
              <Term id="polyrhythm" link={false}>
                Rhythm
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

      {query.isFetching ? <JugglingLoader message="Transforming…" /> : null}
      {query.isError ? (
        <Alert color={dangerColor} title="No patterns">
          {query.error.message}
        </Alert>
      ) : null}
      {query.isSuccess ? (
        <Paper p="sm">
          <Stack gap="xs">
            <Text size="sm" c="dimmed">
              {results.length === 1 ? '1 pattern' : `${results.length} patterns`}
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
