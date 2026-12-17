import { Anchor, Group, SimpleGrid, Text, Tooltip } from '@mantine/core'
import { Link } from 'react-router-dom'
import type { SiteswapInfo } from '../api/types'
import {
  compatiblePatternsHref,
  formatPassingInterface,
  looksLikePassing,
} from '../lib/passingInterface'
import { SiteswapLink } from './SiteswapLink'
import { SiteswapStatesSequence } from './SiteswapStatesSequence'
import { Term } from './Term'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'

const formatBoolean = (value?: boolean) => (value ? 'Yes' : 'No')

const na_ize = (value?: string | number | boolean) =>
  value === undefined ? 'n/a' : value.toString()

interface InfoItem {
  label: string
  term?: string
  value: string
  /** More about the value, shown on hover. */
  hint?: string
}

// In grid order: Period and its full period come out next to each other in
// the one, two and three column layouts alike. A polyrhythm's period counts
// cycles of its rhythm, which it shows with the same pattern in sync
// notation on hover.
const getInfoItems = (info: SiteswapInfo): InfoItem[] => [
  { label: i18next.t('shared.valid', 'Valid'), term: 'valid', value: formatBoolean(info.valid) },
  { label: i18next.t('shared.props', 'Props'), value: na_ize(info.props) },
  { label: i18next.t('siteswapInfo.jugglers', 'Jugglers'), value: na_ize(info.jugglers) },
  { label: i18next.t('shared.maxHeight', 'Max height'), value: na_ize(info.max_height) },
  {
    label: i18next.t('shared.period', 'Period'),
    term: 'period',
    value: info.polyrhythm
      ? i18next.t('shared.countCycles', {
          defaultValue_one: '{{count}} cycle',
          defaultValue_other: '{{count}} cycles',
          count: info.period,
        })
      : na_ize(info.period),
  },
  {
    label: i18next.t('shared.fullPeriod', 'Full period'),
    term: 'full-period',
    value: na_ize(info.full_period),
  },
  { label: i18next.t('shared.prime', 'Prime'), term: 'prime', value: formatBoolean(info.is_prime) },
  {
    label: i18next.t('shared.excited', 'Excited'),
    term: 'excited',
    value: formatBoolean(info.is_excited),
  },
  {
    label: i18next.t('shared.multiplex', 'Multiplex'),
    term: 'multiplex',
    value: na_ize(info.multiplex),
  },
  ...(info.polyrhythm
    ? [
        {
          label: i18next.t('siteswapInfo.polyrhythm', 'Polyrhythm'),
          term: 'polyrhythm',
          value: `${info.polyrhythm.fast}:${info.polyrhythm.slow}`,
          hint: info.sync_notation
            ? i18next.t(
                'siteswapInfo.inSyncNotationSyncNotation',
                'In sync notation: {{sync_notation}}',
                { sync_notation: info.sync_notation },
              )
            : undefined,
        },
      ]
    : []),
]

/** A label, as the glossary term when it is one. */
function Label({ label, term }: { label: string; term?: string }) {
  return (
    <Text size="sm" c="dimmed">
      {term ? <Term id={term}>{label}</Term> : label}
    </Text>
  )
}

function Row({
  label,
  term,
  children,
}: {
  label: string
  term?: string
  children: React.ReactNode
}) {
  return (
    <Group justify="space-between" align="flex-start">
      <Label label={label} term={term} />
      {children}
    </Group>
  )
}

/**
 * A siteswap's properties as a label/value grid, plus (with details) its
 * slide results, entry/exit, states, decomposition, orbits, and inverse. Shared by the
 * Siteswap Info page and the trick page.
 */
export function SiteswapInfoTable({
  info,
  details = true,
  onStateClick,
  activeState,
}: {
  info: SiteswapInfo
  details?: boolean
  /** Makes the listed states clickable (the Info page points them out in its state graph). */
  onStateClick?: (state: string) => void
  activeState?: string | null
}) {
  const { t } = useTranslation()
  return (
    <>
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="xs">
        {getInfoItems(info).map((item) => (
          <Group key={item.label} justify="space-between">
            <Label label={item.label} term={item.term} />
            {item.hint ? (
              <Tooltip label={item.hint}>
                <Text size="sm" fw={500}>
                  {item.value}
                </Text>
              </Tooltip>
            ) : (
              <Text size="sm" fw={500}>
                {item.value}
              </Text>
            )}
          </Group>
        ))}
      </SimpleGrid>

      {details ? (
        <>
          {/* The usual way to write it, when this is another: a rotation (144
              for 441), a repeat (531531 for 531), a sync pattern spelled out
              ((4,2x)(2x,4) for (4,2x)*). */}
          {info.normalized && info.normalized !== info.notation ? (
            <Row label={t('shared.normalized', 'Normalized')} term="normalized">
              <SiteswapLink pattern={info.normalized} />
            </Row>
          ) : null}
          {/* A sync pattern whose hands throw at two rates, written as the
              polyrhythm it is: (8,c)(0,0)(8,0)(0,c)(8,0)(0,0) as ({4,4,4},{6,6}). */}
          {info.polyrhythm_notation ? (
            <Row label={t('siteswapInfo.asAPolyrhythm', 'As a polyrhythm')} term="polyrhythm">
              <SiteswapLink pattern={info.polyrhythm_notation} />
            </Row>
          ) : null}
          {info.slides?.length ? (
            <Row
              label={
                info.flags?.Sync
                  ? t('siteswapInfo.slideToAsync', 'Slide to async')
                  : t('siteswapInfo.slideToSync', 'Slide to sync')
              }
            >
              <Group gap="xs" wrap="wrap" justify="flex-end">
                {info.slides.map((pattern) => (
                  <SiteswapLink key={pattern} pattern={pattern} />
                ))}
              </Group>
            </Row>
          ) : null}
          {info.is_excited && info.entry ? (
            <Row label={t('siteswapInfo.entry', 'Entry')}>
              <Text size="sm">{info.entry}</Text>
            </Row>
          ) : null}
          {/* TODO: add a link to a transition app that allows to
              calculate arbitrary transition from/to of this pattern */}
          {info.is_excited && info.exit ? (
            <Row label={t('siteswapInfo.exit', 'Exit')}>
              <Text size="sm">{info.exit}</Text>
            </Row>
          ) : null}
          {info.states && info.states.length > 0 ? (
            <Row label={t('shared.states', 'States')} term="state">
              <SiteswapStatesSequence
                states={info.states}
                onStateClick={onStateClick}
                activeState={activeState}
              />
            </Row>
          ) : null}
          {info.composition && info.composition.length > 0 ? (
            <Row label={t('siteswapInfo.decomposition', 'Decomposition')} term="decomposition">
              <Group gap="xs" wrap="wrap" justify="flex-end">
                {info.composition.map((p, i) => (
                  <SiteswapLink key={i} pattern={p} />
                ))}
              </Group>
            </Row>
          ) : null}
          {/* An orbit of a vanilla pattern is a pattern of its own, 51 of 531;
              a polyrhythm's is a list of values, which is not. */}
          {info.site_orbits && info.site_orbits.length > 0 ? (
            <Row label={t('shared.orbits', 'Orbits')} term="orbit">
              <Group gap="xs" wrap="wrap" justify="flex-end">
                {info.site_orbits.map((p, i) =>
                  info.polyrhythm ? (
                    <Text key={i} size="sm">
                      {p}
                    </Text>
                  ) : (
                    <SiteswapLink key={i} pattern={p} />
                  ),
                )}
              </Group>
            </Row>
          ) : null}
          {info.inverse ? (
            <Row label={t('siteswapInfo.inverse', 'Inverse')} term="inverse">
              <SiteswapLink pattern={info.inverse} />
            </Row>
          ) : null}
          {/* Juggled four handed, two jugglers throwing in turn: which catches
              are passes. Patterns that share it are compatible, so it links
              to the generator's search for them. */}
          {info.passing_interface && looksLikePassing(info) ? (
            <Row label={t('shared.passingInterface', 'Passing Interface')}>
              <Tooltip
                label={t('siteswapInfo.findTheCompatiblePatterns', 'Find the compatible patterns')}
              >
                <Anchor
                  component={Link}
                  to={compatiblePatternsHref(info.passing_interface, info.props ?? 0)}
                  size="sm"
                  ff="monospace"
                >
                  {formatPassingInterface(info.passing_interface)}
                </Anchor>
              </Tooltip>
            </Row>
          ) : null}
        </>
      ) : null}
    </>
  )
}
