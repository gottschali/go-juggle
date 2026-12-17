import {
  Alert,
  Group,
  NumberInput,
  Paper,
  SegmentedControl,
  Select,
  Stack,
  Text,
  TextInput,
} from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { useLocation, useMatch, useNavigate } from 'react-router-dom'
import { siteswapQueries } from '../api/siteswap'
import type { PrechacResult } from '../api/types'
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
import { propsPerJuggler } from '../lib/passingInterface'

type Tool = 'retime' | 'slide' | 'prechac'

/** What each transformation does, said under its choice. */
const TOOL_HELP: Record<Tool, string> = {
  get retime() {
    return i18next.t('siteswap.transform.handsThrowsOrder')
  },
  get slide() {
    return i18next.t('siteswap.transform.handMovesBeat')
  },
  get prechac() {
    return i18next.t('siteswap.transform.prechacHelp')
  },
}

const TOOLS: Tool[] = ['retime', 'slide', 'prechac']
const isTool = (value: string | undefined): value is Tool => TOOLS.includes(value as Tool)

/**
 * The Siteswap Transformations page: a pattern turned into others, onto a
 * polyrhythm's beats (re-time), between async and sync (slide), or to and
 * from Prechac notation. Every result links to Siteswap Info. Sliding also
 * shows the ladders before and after the change in hand timing.
 *
 * Each tool has its own path, /apps/transform/slide; the page's own path
 * re-times, or opens the tool an older link's ?tool= names. The Prechac
 * tool takes PrechacThis's ?pattern=[p(4.5,1,7),...]&persons=2, so its links
 * carry over with only the host and path changed.
 */
export default function SiteswapTransformPanel() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const toolInPath = useMatch('/apps/transform/:tool')?.params.tool
  // The address bar carries the settings, so a link, back or a reload keeps them.
  const [urlTool] = useUrlState('transformTool')
  const tool: Tool = isTool(toolInPath) ? toolInPath : urlTool
  const [pattern, setPattern] = useUrlState(
    'pattern',
    tool === 'prechac' ? '966' : '(6x,2x)(4,6x)(4x,0)(6,4)',
  )
  const [rhythm, setRhythm] = useUrlState('rhythm', '4:3')
  const [jugglers, setJugglers] = useUrlState('prechacJugglers')
  const [debounced] = useDebouncedValue(pattern.trim(), 350)

  // Another tool is another path; the pattern goes along, and the jugglers
  // only where they mean something.
  const chooseTool = (next: Tool) => {
    const search = new URLSearchParams(location.search)
    search.delete('tool')
    if (next !== 'prechac') search.delete('persons')
    void navigate({ pathname: `/apps/transform/${next}`, search: search.toString() })
  }

  const transform = useQuery({
    ...(tool === 'retime'
      ? siteswapQueries.retime(debounced, rhythm)
      : siteswapQueries.slide(debounced)),
    enabled: tool !== 'prechac' && debounced.length > 0,
    retry: false,
  })
  const prechac = useQuery({
    ...siteswapQueries.prechac(debounced, jugglers),
    enabled: tool === 'prechac' && debounced.length > 0,
    retry: false,
  })
  const query = tool === 'prechac' ? prechac : transform
  const results = transform.data?.siteswaps ?? []

  return (
    <Stack gap="md">
      {tool === 'prechac' ? (
        <TextInput
          label={t('siteswap.transform.prechacPattern')}
          placeholder="966, 4.5p 3 3"
          value={pattern}
          onChange={(e) => void setPattern(e.currentTarget.value)}
        />
      ) : (
        <SiteswapPatternInput
          appId="transform"
          value={pattern}
          onChange={(v) => void setPattern(v)}
        />
      )}
      <Group align="flex-end" gap="md" wrap="wrap">
        <SegmentedControl
          aria-label={t('siteswap.transform.transformation')}
          value={tool}
          onChange={(value) => chooseTool(value as Tool)}
          data={[
            { value: 'retime', label: t('siteswap.transform.reTime') },
            { value: 'slide', label: t('siteswap.transform.slideAsyncSync') },
            { value: 'prechac', label: t('siteswap.transform.prechac') },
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
        {tool === 'prechac' ? (
          <NumberInput
            label={t('siteswap.info.jugglers')}
            value={jugglers}
            onChange={(value) => typeof value === 'number' && void setJugglers(value)}
            min={2}
            max={9}
            clampBehavior="strict"
            allowDecimal={false}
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
      {tool === 'prechac' && prechac.isSuccess ? <PrechacCard result={prechac.data} /> : null}
      {tool !== 'prechac' && transform.isSuccess ? (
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
      {tool === 'slide' && (transform.isSuccess || transform.isError) ? (
        <SiteswapSlidePreview
          key={debounced}
          pattern={debounced}
          failed={transform.isError}
          results={results}
        />
      ) : null}
    </Stack>
  )
}

/** A pattern in Prechac notation beside the same as a siteswap. */
function PrechacCard({ result }: { result: PrechacResult }) {
  const { t } = useTranslation()
  const siteswap = result.siteswap
  if (!siteswap) return null
  return (
    <Paper p="sm">
      <Stack gap="xs">
        <Group justify="space-between" wrap="wrap" gap="xs">
          <Text size="sm">
            <Term id="prechac">{t('siteswap.transform.prechacNotation')}</Term>
          </Text>
          <Text ff="monospace" fw={600}>
            {result.prechac}
          </Text>
        </Group>
        <Group justify="space-between" wrap="wrap" gap="xs">
          <Text size="sm">{t('siteswap.transform.asSiteswap')}</Text>
          <SiteswapLink pattern={siteswap.notation} />
        </Group>
        <Text size="sm" c="dimmed">
          {t('siteswap.transform.prechacProps', {
            props: countOf('prop', siteswap.props ?? 0),
            each: propsPerJuggler(siteswap.props ?? 0, result.jugglers),
            jugglers: result.jugglers,
          })}
        </Text>
      </Stack>
    </Paper>
  )
}
