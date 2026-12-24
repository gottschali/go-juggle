import { Alert, Group, SegmentedControl, Select, Stack, Text } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useMemo } from 'react'
import { useLocation, useMatch, useNavigate } from 'react-router-dom'
import { JugglersIcon } from '../icons'
import { siteswapQueries } from '../api/siteswap'
import type { PrechacResult, TransformResult } from '../api/types'
import { dangerColor } from '../colors'
import { RHYTHMS } from '../lib/polyrhythm'
import { fieldHintProps } from '../lib/fieldHint'
import { FILLERS, isSprungDirection } from '../lib/sprung'
import { useUrlState } from '../lib/urlState'
import { FieldLabel } from './FieldLabel'
import { JugglerSheets } from './JugglerSheets'
import { JugglingLoader } from './JugglingLoader'
import { SiteswapLink } from './SiteswapLink'
import { SiteswapPatternInput } from './SiteswapPatternInput'
import { SiteswapRearrange } from './SiteswapRearrange'
import { TransformResultCard, TransformResultRow } from './TransformResultCard'
import type { SiteswapConstraints } from '../lib/siteswapCompletions'
import { SiteswapSlidePreview } from './SiteswapSlidePreview'
import { Term } from './Term'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'
import { countOf } from '../lib/noun'
import { propsPerJuggler } from '../lib/passingInterface'

type Tool = 'retime' | 'slide' | 'sprung' | 'prechac' | 'rearrange'

/** What each transformation does, said under its choice. */
const TOOL_HELP: Record<Tool, string> = {
  get retime() {
    return i18next.t('siteswap.transform.handsThrowsOrder')
  },
  get slide() {
    return i18next.t('siteswap.transform.handMovesBeat')
  },
  get sprung() {
    return i18next.t('siteswap.transform.sprungHelp')
  },
  get prechac() {
    return i18next.t('siteswap.transform.prechacHelp')
  },
  get rearrange() {
    return i18next.t('siteswap.transform.rearrangeHelp')
  },
}

const TOOLS: Tool[] = ['rearrange', 'retime', 'slide', 'sprung', 'prechac']

/** How many jugglers a Prechac pattern can be shared by. */
const JUGGLER_COUNTS = ['2', '3', '4', '5', '6', '7', '8', '9', '10']
/** A sync pattern is turned back, an async one sprung: which is no choice. */
const sprungQuery = (pattern: string, filler: number) =>
  isSprungDirection(pattern) === 'desprung'
    ? siteswapQueries.desprung(pattern, filler)
    : siteswapQueries.sprung(pattern, filler)

const isTool = (value: string | undefined): value is Tool => TOOLS.includes(value as Tool)

/**
 * The Siteswap Transformations page: a pattern turned into others, onto a
 * polyrhythm's beats (re-time), between async and sync (slide), or to and
 * from Prechac notation, or throws put in an order that juggles (rearrange).
 * Every result links to Siteswap Info, in a TransformResultCard, alike for
 * every tool. Sliding also shows the ladders before and after the change in
 * hand timing.
 *
 * Each tool has its own path, /apps/transform/slide; the page's own path
 * rearranges, or opens the tool an older link's ?tool= names. The Prechac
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
    { prechac: '966', sprung: '423', rearrange: '57391' }[tool as string] ??
      '(6x,2x)(4,6x)(4x,0)(6,4)',
  )
  const [rhythm, setRhythm] = useUrlState('rhythm', '4:3')
  const [jugglers, setJugglers] = useUrlState('prechacJugglers')
  const [filler, setFiller] = useUrlState('sprungFiller')
  const fillerFieldId = useId()
  const [debounced] = useDebouncedValue(pattern.trim(), 350)

  // Another tool is another path; the pattern goes along, and the jugglers
  // only where they mean something.
  const chooseTool = (next: Tool) => {
    const search = new URLSearchParams(location.search)
    search.delete('tool')
    if (next !== 'prechac') search.delete('persons')
    if (next !== 'sprung') search.delete('filler')
    void navigate({ pathname: `/apps/transform/${next}`, search: search.toString() })
  }

  const transform = useQuery({
    ...(tool === 'retime'
      ? siteswapQueries.retime(debounced, rhythm)
      : tool === 'sprung'
        ? sprungQuery(debounced, filler)
        : siteswapQueries.slide(debounced)),
    enabled: tool !== 'prechac' && tool !== 'rearrange' && debounced.length > 0,
    retry: false,
  })
  const prechac = useQuery({
    ...siteswapQueries.prechac(debounced, jugglers),
    enabled: tool === 'prechac' && debounced.length > 0,
    retry: false,
  })
  const query = tool === 'prechac' ? prechac : transform

  // A plain pattern goes into Prechac notation when its period and the
  // jugglers have no factor in common: 966 for two, not 86.
  const prechacConstraints = useMemo(
    (): SiteswapConstraints => ({
      supports: ['passing', 'prechac'],
      periodCoprimeWith: jugglers,
      jugglers,
    }),
    [jugglers],
  )

  // Suggest what the tool takes, worked out the way it will be: re-timing
  // solo async or sync onto the rhythm, sliding a hand with multiplexes too.
  const queryClient = useQueryClient()
  const patternConstraints = useMemo((): SiteswapConstraints => {
    const someResult = (result: Promise<TransformResult>) =>
      result.then(
        ({ siteswaps }) => (siteswaps?.length ?? 0) > 0,
        () => false,
      )
    return tool === 'retime'
      ? {
          supports: ['sync'],
          limit: 16,
          accepts: (candidate) =>
            someResult(
              queryClient.fetchQuery({
                ...siteswapQueries.retime(candidate, rhythm),
                retry: false,
              }),
            ),
        }
      : tool === 'sprung'
        ? {
            supports: ['sync'],
            limit: 16,
            accepts: (candidate) =>
              someResult(
                queryClient.fetchQuery({ ...sprungQuery(candidate, filler), retry: false }),
              ),
          }
        : {
            supports: ['sync', 'multiplex'],
            limit: 16,
            accepts: (candidate) =>
              someResult(
                queryClient.fetchQuery({ ...siteswapQueries.slide(candidate), retry: false }),
              ),
          }
  }, [tool, rhythm, filler, queryClient])
  const toolData = [
    { value: 'rearrange', label: t('siteswap.transform.rearrange') },
    { value: 'retime', label: t('siteswap.transform.reTime') },
    { value: 'slide', label: t('siteswap.transform.slideAsyncSync') },
    { value: 'sprung', label: t('siteswap.transform.sprung') },
    { value: 'prechac', label: t('siteswap.transform.prechac') },
  ]
  const results = transform.data?.siteswaps ?? []

  return (
    <Stack gap="md">
      {tool === 'prechac' ? (
        // The jugglers beside the pattern, so the notation needs no 3: prefix
        <Group gap="xs" align="flex-end" wrap="nowrap">
          <Select
            label={t('siteswap.info.jugglers')}
            leftSection={<JugglersIcon size={16} />}
            data={JUGGLER_COUNTS}
            value={String(jugglers)}
            onChange={(value) => value && void setJugglers(Number(value))}
            allowDeselect={false}
            w={96}
          />
          <SiteswapPatternInput
            label={t('siteswap.transform.prechacPattern')}
            value={pattern}
            onChange={(v) => void setPattern(v)}
            constraints={prechacConstraints}
            inputProps={{
              placeholder: '966, 4.5p 3 3',
              style: { flex: 1 },
              // The conversion below says whether it works for these jugglers;
              // the field's own check would read the pattern for two.
              rightSection: null,
            }}
          />
        </Group>
      ) : tool === 'rearrange' ? (
        // Throws that need not juggle yet: no siteswaps suggested, no
        // validity check, which would call most of them wrong
        <SiteswapPatternInput
          label={t('siteswap.rearrange.throws')}
          value={pattern}
          onChange={(v) => void setPattern(v)}
          assistance={false}
          inputProps={{ rightSection: null }}
        />
      ) : (
        <SiteswapPatternInput
          appId="transform"
          value={pattern}
          onChange={(v) => void setPattern(v)}
          constraints={patternConstraints}
        />
      )}
      <Group align="flex-end" gap="md" wrap="wrap">
        {/* four choices do not fit a phone's width: a select there */}
        <SegmentedControl
          visibleFrom="sm"
          aria-label={t('siteswap.transform.transformation')}
          value={tool}
          onChange={(value) => chooseTool(value as Tool)}
          data={toolData}
        />
        <Select
          hiddenFrom="sm"
          aria-label={t('siteswap.transform.transformation')}
          data={toolData}
          value={tool}
          onChange={(value) => value && chooseTool(value as Tool)}
          allowDeselect={false}
          w={200}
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
        {tool === 'sprung' ? (
          <Stack gap={0}>
            <FieldLabel
              fieldId={fillerFieldId}
              label={t('siteswap.transform.sprungFiller')}
              hintLabel={t('siteswap.transform.aboutSprungFiller')}
              hint={t('siteswap.transform.sprungFillerHelp')}
            />
            <Select
              {...fieldHintProps(fillerFieldId)}
              data={FILLERS}
              value={String(filler)}
              onChange={(value) => value && void setFiller(Number(value))}
              allowDeselect={false}
              w={120}
            />
          </Stack>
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
      {tool === 'rearrange' ? <SiteswapRearrange throws={pattern} framed /> : null}
      {tool === 'prechac' && prechac.isSuccess ? <PrechacCard result={prechac.data} /> : null}
      {/* Jugglers throwing together are a passing siteswap, whose ladder
          says who holds and throws what. Jugglers taking turns show as a
          vanilla siteswap, whose ladder is a solo one (#505). */}
      {tool === 'prechac' && prechac.data?.siteswap && (prechac.data.siteswap.jugglers ?? 1) > 1 ? (
        <JugglerSheets pattern={prechac.data.siteswap.notation} />
      ) : null}
      {tool !== 'prechac' && transform.isSuccess ? (
        <TransformResultCard>
          <Text size="sm" c="dimmed">
            {countOf('pattern', results.length)}
          </Text>
          {results.map((s) => (
            <TransformResultRow key={s.notation} label={<SiteswapLink pattern={s.notation} />}>
              {tool === 'sprung' && s.props ? (
                <Text size="sm" c="dimmed">
                  {countOf('prop', s.props)}
                </Text>
              ) : null}
            </TransformResultRow>
          ))}
        </TransformResultCard>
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
  return (
    <TransformResultCard>
      <TransformResultRow
        label={
          <Text size="sm">
            <Term id="prechac">{t('siteswap.transform.prechacNotation')}</Term>
          </Text>
        }
      >
        {/* to its own Siteswap Info page, which a siteswap's page is when one writes it */}
        <SiteswapLink pattern={result.prechac} />
      </TransformResultRow>
      {result.words && result.words.length > 0 ? (
        <TransformResultRow label={t('siteswap.info.prechacWords')}>
          <Text size="sm">{result.words.join(', ')}</Text>
        </TransformResultRow>
      ) : null}
      {siteswap ? (
        <TransformResultRow label={t('siteswap.transform.asSiteswap')}>
          <SiteswapLink pattern={siteswap.notation} />
        </TransformResultRow>
      ) : (
        <Text size="sm" c="dimmed">
          {t('siteswap.transform.prechacOnly')}
        </Text>
      )}
      <Text size="sm" c="dimmed">
        {t('siteswap.transform.prechacProps', {
          props: countOf('prop', result.props),
          each: propsPerJuggler(result.props, result.jugglers),
          jugglers: result.jugglers,
        })}
      </Text>
    </TransformResultCard>
  )
}
