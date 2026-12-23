import { Anchor, Box, Group, SimpleGrid, Stack, Text, Tooltip } from '@mantine/core'
import { Link } from 'react-router-dom'
import type { SiteswapInfo } from '../api/types'
import {
  compatiblePatternsHref,
  formatPassingInterface,
  isPassingNotation,
  looksLikePassing,
  propsPerJuggler,
} from '../lib/passingInterface'
import { JugglerRows } from './JugglerRows'
import { PassTable } from './PassTable'
import { SiteswapLink } from './SiteswapLink'
import { SiteswapStatesSequence } from './SiteswapStatesSequence'
import { Term } from './Term'
import { SectionTitle } from './TrickSectionTitle'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'
import { noun } from '../lib/noun'
import { describeFeatures, featuresOf } from '../lib/patternFeatures'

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
const getInfoItems = (info: SiteswapInfo, typed?: SiteswapInfo): InfoItem[] => {
  const items = [...allInfoItems(info), notationItem(info, typed)]
  // Jugglers a fraction of a beat apart, written only in Prechac notation,
  // have their counts but not yet the facts the pattern model gives
  // (ADR 0012).
  if (info.flags?.Prechac && !info.as_siteswap) {
    const counts = [
      i18next.t('common.valid'),
      noun('prop', 2, 'title'),
      i18next.t('siteswap.info.jugglers'),
      i18next.t('common.maxHeight'),
      i18next.t('common.period'),
      i18next.t('siteswap.info.writtenIn'),
    ]
    return items.filter((item) => counts.includes(item.label))
  }
  return items
}

/**
 * The notations the pattern is written in (ADR 0012): vanilla, or the
 * extensions it uses, "Passing and Prechac". A pattern typed in another
 * notation than the one shown, a Prechac pattern as its siteswap, names
 * the typed one, which the hint spells out.
 */
const notationItem = (info: SiteswapInfo, typed?: SiteswapInfo): InfoItem => {
  const features = featuresOf(typed ?? info)
  const named = describeFeatures(features)
  return {
    label: i18next.t('siteswap.info.writtenIn'),
    value:
      features.length > 0
        ? named.charAt(0).toUpperCase() + named.slice(1)
        : i18next.t('siteswap.info.vanillaNotation'),
    hint:
      typed && typed.notation !== info.notation
        ? i18next.t('siteswap.info.writtenAs', { notation: typed.notation })
        : undefined,
  }
}

const allInfoItems = (info: SiteswapInfo): InfoItem[] => [
  { label: i18next.t('common.valid'), term: 'valid', value: formatBoolean(info.valid) },
  {
    label: noun('prop', 2, 'title'),
    // shared among jugglers, also what each has, but for a pattern written
    // for several, whose Passing section says that and how many they are
    value:
      info.props !== undefined && (info.jugglers ?? 1) > 1 && !isPassingNotation(info)
        ? i18next.t('siteswap.info.propsEach', {
            props: info.props,
            each: propsPerJuggler(info.props, info.jugglers ?? 1),
          })
        : na_ize(info.props),
  },
  ...(isPassingNotation(info)
    ? []
    : [{ label: i18next.t('siteswap.info.jugglers'), value: na_ize(info.jugglers) }]),
  { label: i18next.t('common.maxHeight'), value: na_ize(info.max_height) },
  {
    label: i18next.t('common.period'),
    term: 'period',
    value: info.polyrhythm
      ? i18next.t('siteswap.info.countCycles', { count: info.period })
      : na_ize(info.period),
  },
  {
    label: i18next.t('siteswap.fullPeriod'),
    term: 'full-period',
    value: na_ize(info.full_period),
  },
  { label: i18next.t('common.prime'), term: 'prime', value: formatBoolean(info.is_prime) },
  {
    label: i18next.t('common.excited'),
    term: 'excited',
    value: formatBoolean(info.is_excited),
  },
  {
    label: i18next.t('common.multiplex'),
    term: 'multiplex',
    value: na_ize(info.multiplex),
  },
  ...(info.polyrhythm
    ? [
        {
          label: i18next.t('siteswap.info.polyrhythm'),
          term: 'polyrhythm',
          value: `${info.polyrhythm.fast}:${info.polyrhythm.slow}`,
          hint: info.sync_notation
            ? i18next.t('siteswap.info.syncNotation', { sync_notation: info.sync_notation })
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
 * slide results, entry/exit, states, decomposition, orbits, inverse and dual. Shared by the
 * Siteswap Info page and the trick page.
 */
export function SiteswapInfoTable({
  info,
  typed,
  details = true,
  passing = true,
  onStateClick,
  activeState,
}: {
  info: SiteswapInfo
  /** The pattern as typed, when it shows as another: a Prechac pattern as its siteswap. */
  typed?: SiteswapInfo
  details?: boolean
  /** The passing fields, at the end; off where the page shows them on their own (PassingInfo). */
  passing?: boolean
  /** Makes the listed states clickable (the Info page points them out in its state graph). */
  onStateClick?: (state: string) => void
  activeState?: string | null
}) {
  const { t } = useTranslation()
  return (
    <>
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="xs">
        {getInfoItems(info, typed).map((item) => (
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
            <Row label={t('common.normalized')} term="normalized">
              <SiteswapLink pattern={info.normalized} />
            </Row>
          ) : null}
          {/* A sync pattern whose hands throw at two rates, written as the
              polyrhythm it is: (8,c)(0,0)(8,0)(0,c)(8,0)(0,0) as ({4,4,4},{6,6}). */}
          {info.polyrhythm_notation ? (
            <Row label={t('siteswap.info.asA')} term="polyrhythm">
              <SiteswapLink pattern={info.polyrhythm_notation} />
            </Row>
          ) : null}
          {info.slides?.length ? (
            <Row
              label={
                info.flags?.Sync ? t('siteswap.info.slideAsync') : t('siteswap.info.slideSync')
              }
            >
              <Group gap="xs" wrap="wrap" justify="flex-end">
                {info.slides.map((pattern) => (
                  <SiteswapLink key={pattern} pattern={pattern} />
                ))}
              </Group>
            </Row>
          ) : null}
          {/* A sprung pattern is the sprung version of an async one: (6x,2x)* of 3. */}
          {info.unsprung ? (
            <Row label={t('siteswap.info.sprung')} term="sprung">
              <SiteswapLink pattern={info.unsprung} />
            </Row>
          ) : null}
          {info.is_excited && info.entry ? (
            <Row label={t('siteswap.info.entry')}>
              <Text size="sm">{info.entry}</Text>
            </Row>
          ) : null}
          {/* TODO: add a link to a transition app that allows to
              calculate arbitrary transition from/to of this pattern */}
          {info.is_excited && info.exit ? (
            <Row label={t('siteswap.info.exit')}>
              <Text size="sm">{info.exit}</Text>
            </Row>
          ) : null}
          {info.states && info.states.length > 0 ? (
            <Row label={noun('state', 2, 'title')} term="state">
              <SiteswapStatesSequence
                states={info.states}
                onStateClick={onStateClick}
                activeState={activeState}
              />
            </Row>
          ) : null}
          {info.composition && info.composition.length > 0 ? (
            <Row label={t('siteswap.info.decomposition')} term="composite">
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
            <Row label={noun('orbit', 2, 'title')} term="orbit">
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
            <Row label={t('siteswap.info.inverse')} term="inverse">
              <SiteswapLink pattern={info.inverse} />
            </Row>
          ) : null}
          {info.dual ? (
            <Row label={t('siteswap.info.dual')} term="dual">
              <SiteswapLink pattern={info.dual} />
            </Row>
          ) : null}
          {passing ? <PassingInfo info={info} /> : null}
        </>
      ) : null}
    </>
  )
}

/**
 * What a pattern says to passers: its juggler rows and pass table (ADR
 * 0013), and, juggled four handed by two jugglers in turn, its passing
 * interface and Prechac form. A pattern written for several jugglers gets
 * them under a heading of its own (unless the page gives one: `heading`);
 * one that may be solo too, like 966, keeps them as the last rows of its
 * table. Nothing for a pattern with none of these.
 */
export function PassingInfo({ info, heading = true }: { info: SiteswapInfo; heading?: boolean }) {
  const { t } = useTranslation()
  const rows = info.rows && info.rows.length > 0 ? info.rows : null
  const fourHanded = looksLikePassing(info)
  const passing = isPassingNotation(info)
  if (!passing && !rows && !(fourHanded && (info.passing_interface || info.prechac))) return null
  return (
    <>
      {heading && passing ? (
        <Box mt="sm">
          <SectionTitle>{t('siteswap.info.passing')}</SectionTitle>
        </Box>
      ) : null}
      {passing && info.jugglers !== undefined ? (
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
          <Group justify="space-between">
            <Label label={t('siteswap.info.jugglers')} />
            <Text size="sm" fw={500}>
              {info.jugglers}
            </Text>
          </Group>
          {info.props !== undefined ? (
            <Group justify="space-between">
              <Label label={t('siteswap.info.propsPerJuggler')} />
              <Text size="sm" fw={500}>
                {propsPerJuggler(info.props, info.jugglers)}
              </Text>
            </Group>
          ) : null}
        </SimpleGrid>
      ) : null}
      {/* An async passing pattern as passers write it, a row per juggler,
          3B 3 3 over 3A 3 3 for <3p33|3p33>, and each throw as a self (S)
          or a pass and to whom (P_B): each its own block, large and
          centred, as passers read them. */}
      {rows ? (
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="md" my="xs">
          <Stack gap={4} align="center">
            <Label label={t('siteswap.info.jugglerRows')} term="passing" />
            <JugglerRows rows={rows} />
          </Stack>
          <Stack gap={4} align="center">
            <Label label={t('siteswap.info.passes')} />
            <PassTable rows={rows} />
          </Stack>
        </SimpleGrid>
      ) : null}
      {/* Juggled four handed, two jugglers throwing in turn: which catches
          are passes. Patterns that share it are compatible, so it links
          to the generator's search for them. */}
      {info.passing_interface && fourHanded ? (
        <Row label={t('common.passingInterface')}>
          <Tooltip label={t('siteswap.info.findCompatiblePatterns')}>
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
      {/* The same, two jugglers taking turns, as one juggler's throws. */}
      {info.prechac && fourHanded ? (
        <Row label={t('siteswap.info.prechac')} term="prechac">
          <Tooltip label={t('siteswap.info.prechacOpen')}>
            <Anchor
              component={Link}
              to={`/apps/transform/prechac?pattern=${encodeURIComponent(info.notation)}`}
              size="sm"
              ff="monospace"
            >
              {info.prechac}
            </Anchor>
          </Tooltip>
        </Row>
      ) : null}
      {/* What jugglers call those throws: double pass, self, self. */}
      {info.prechac_words && info.prechac_words.length > 0 && fourHanded ? (
        <Row label={t('siteswap.info.prechacWords')}>
          <Text size="sm" ta="right">
            {info.prechac_words.join(', ')}
          </Text>
        </Row>
      ) : null}
    </>
  )
}
