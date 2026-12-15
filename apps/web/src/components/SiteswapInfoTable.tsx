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
  { label: 'Valid', term: 'valid', value: formatBoolean(info.valid) },
  { label: 'Props', value: na_ize(info.props) },
  { label: 'Jugglers', value: na_ize(info.jugglers) },
  { label: 'Max height', value: na_ize(info.max_height) },
  {
    label: 'Period',
    term: 'period',
    value: info.polyrhythm
      ? `${info.period} ${info.period === 1 ? 'cycle' : 'cycles'}`
      : na_ize(info.period),
  },
  { label: 'Full period', term: 'full-period', value: na_ize(info.full_period) },
  { label: 'Prime', term: 'prime', value: formatBoolean(info.is_prime) },
  { label: 'Excited', term: 'excited', value: formatBoolean(info.is_excited) },
  { label: 'Multiplex', term: 'multiplex', value: na_ize(info.multiplex) },
  ...(info.polyrhythm
    ? [
        {
          label: 'Polyrhythm',
          term: 'polyrhythm',
          value: `${info.polyrhythm.fast}:${info.polyrhythm.slow}`,
          hint: info.sync_notation ? `In sync notation: ${info.sync_notation}` : undefined,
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
            <Row label="Normalized" term="normalized">
              <SiteswapLink pattern={info.normalized} />
            </Row>
          ) : null}
          {/* A sync pattern whose hands throw at two rates, written as the
              polyrhythm it is: (8,c)(0,0)(8,0)(0,c)(8,0)(0,0) as ({4,4,4},{6,6}). */}
          {info.polyrhythm_notation ? (
            <Row label="As a polyrhythm" term="polyrhythm">
              <SiteswapLink pattern={info.polyrhythm_notation} />
            </Row>
          ) : null}
          {info.slides?.length ? (
            <Row label={info.flags?.Sync ? 'Slide to async' : 'Slide to sync'}>
              <Group gap="xs" wrap="wrap" justify="flex-end">
                {info.slides.map((pattern) => (
                  <SiteswapLink key={pattern} pattern={pattern} />
                ))}
              </Group>
            </Row>
          ) : null}
          {info.is_excited && info.entry ? (
            <Row label="Entry">
              <Text size="sm">{info.entry}</Text>
            </Row>
          ) : null}
          {/* TODO: add a link to a transition app that allows to
              calculate arbitrary transition from/to of this pattern */}
          {info.is_excited && info.exit ? (
            <Row label="Exit">
              <Text size="sm">{info.exit}</Text>
            </Row>
          ) : null}
          {info.states && info.states.length > 0 ? (
            <Row label="States" term="state">
              <SiteswapStatesSequence
                states={info.states}
                onStateClick={onStateClick}
                activeState={activeState}
              />
            </Row>
          ) : null}
          {info.composition && info.composition.length > 0 ? (
            <Row label="Decomposition" term="decomposition">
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
            <Row label="Orbits" term="orbit">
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
            <Row label="Inverse" term="inverse">
              <SiteswapLink pattern={info.inverse} />
            </Row>
          ) : null}
          {/* Juggled four handed, two jugglers throwing in turn: which catches
              are passes. Patterns that share it are compatible, so it links
              to the generator's search for them. */}
          {info.passing_interface && looksLikePassing(info) ? (
            <Row label="Passing Interface">
              <Tooltip label="Find the compatible patterns">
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
