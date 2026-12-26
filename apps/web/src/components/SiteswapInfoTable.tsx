import {
  ActionIcon,
  Anchor,
  Box,
  Button,
  Collapse,
  Group,
  SimpleGrid,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core'
import { Fragment, useState, type ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import i18next from 'i18next'
import type { SiteswapInfo } from '../api/types'
import { excitedColor, groundStateColor, yesColor } from '../colors'
import { ExcitedIcon, GroundStateIcon, NoIcon, PlayIcon, YesIcon } from '../icons'
import {
  compatiblePatternsHref,
  formatPassingInterface,
  isPassingNotation,
  looksLikePassing,
  propsPerJuggler,
} from '../lib/passingInterface'
import { noun } from '../lib/noun'
import { describeFeatures, featuresOf } from '../lib/patternFeatures'
import { StartPosition } from './HandSide'
import { JugglerRows } from './JugglerRows'
import { PassTable } from './PassTable'
import { PropCountIcon } from './PropCountIcon'
import { SiteswapLink } from './SiteswapLink'
import { SiteswapStatesSequence } from './SiteswapStatesSequence'
import { Term } from './Term'
import { SectionTitle } from './TrickSectionTitle'

const na_ize = (value?: string | number | boolean) =>
  value === undefined ? 'n/a' : value.toString()

/**
 * Jugglers a fraction of a beat apart, written only in Prechac notation,
 * have their counts but not yet the facts the pattern model gives (ADR
 * 0012).
 */
const isFractional = (info: SiteswapInfo) => Boolean(info.flags?.Prechac && !info.as_siteswap)

/** Shared among jugglers, also what each has, but for a pattern written for several. */
const propsValue = (info: SiteswapInfo) =>
  info.props !== undefined && (info.jugglers ?? 1) > 1 && !isPassingNotation(info)
    ? i18next.t('siteswap.info.propsEach', {
        props: info.props,
        each: propsPerJuggler(info.props, info.jugglers ?? 1),
      })
    : na_ize(info.props)

/** A polyrhythm's period counts cycles of its rhythm. */
const periodValue = (info: SiteswapInfo) =>
  info.polyrhythm
    ? i18next.t('siteswap.info.countCycles', { count: info.period })
    : na_ize(info.period)

/** Jugglers, where it says something: a pattern for several, not written for passing (whose Passing section has them). */
const showsJugglers = (info: SiteswapInfo) => (info.jugglers ?? 1) > 1 && !isPassingNotation(info)

/**
 * The notations the pattern is written in (ADR 0012): vanilla, or the
 * extensions it uses, "Passing and Prechac". A pattern typed in another
 * notation than the one shown, a Prechac pattern as its siteswap, names
 * the typed one, which the hint spells out.
 */
function notationValue(info: SiteswapInfo, typed?: SiteswapInfo) {
  const features = featuresOf(typed ?? info)
  const named = describeFeatures(features)
  return {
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

/** A label, as the glossary term when it is one. */
function Label({ label, term }: { label: string; term?: string }) {
  return (
    <Text size="sm" c="dimmed">
      {term ? <Term id={term}>{label}</Term> : label}
    </Text>
  )
}

function Row({ label, term, children }: { label: string; term?: string; children: ReactNode }) {
  return (
    <Group justify="space-between" align="flex-start" wrap="nowrap">
      <Label label={label} term={term} />
      {children}
    </Group>
  )
}

/** A row's value as text, with more about it on hover. */
function Value({ children, hint }: { children: ReactNode; hint?: string }) {
  const value = (
    <Text size="sm" fw={500} ta="right">
      {children}
    </Text>
  )
  return hint ? <Tooltip label={hint}>{value}</Tooltip> : value
}

/** Yes or no as a check or a cross, named for screen readers. */
function YesNo({ value }: { value?: boolean }) {
  const { t } = useTranslation()
  const label = value ? t('siteswap.info.yes') : t('siteswap.info.no')
  const Mark = value ? YesIcon : NoIcon
  return (
    <Box c={value ? yesColor : 'dimmed'} role="img" aria-label={label} lh={0}>
      <Mark size={18} weight="bold" aria-hidden />
    </Box>
  )
}

/** Links to patterns, wrapping at the right. */
function PatternLinks({ patterns }: { patterns: string[] }) {
  return (
    <Group gap="xs" wrap="wrap" justify="flex-end">
      {patterns.map((p, i) => (
        <SiteswapLink key={i} pattern={p} />
      ))}
    </Group>
  )
}

/** A way to start a pattern: right away, written from the beat it starts on, or with its entry throws first. */
export interface PatternStart {
  notation: string
  entry?: boolean
}

/**
 * Whether the pattern starts from the base pattern, or the throws that get
 * into it and out again, or how to hold the props to start it right away:
 * what a juggler looks for first.
 */
function TransitionLine({
  info,
  onPlayStart,
  playingStart,
}: {
  info: SiteswapInfo
  playingStart?: PatternStart | null
  onPlayStart?: (start: PatternStart) => void
}) {
  const { t } = useTranslation()
  const playButton = (start: PatternStart, label: string) =>
    onPlayStart ? (
      <Tooltip label={label}>
        <ActionIcon
          variant={
            playingStart?.notation === start.notation && playingStart.entry === start.entry
              ? 'filled'
              : undefined
          }
          onClick={() => onPlayStart(start)}
          aria-label={label}
        >
          <PlayIcon size={16} />
        </ActionIcon>
      </Tooltip>
    ) : null
  const throws = <Text span ff="monospace" fw={600} />
  if (!info.is_excited) {
    return (
      <Group gap="xs" wrap="nowrap">
        <Box c={groundStateColor} lh={0}>
          <GroundStateIcon size={20} aria-hidden />
        </Box>
        <Text size="sm">
          <Trans
            i18nKey="siteswap.info.groundStateNoEntry"
            components={{ term: <Term id="ground-state" /> }}
          />
        </Text>
        {info.direct_starts?.map(({ notation }) => (
          <Fragment key={notation}>
            {playButton({ notation }, t('siteswap.info.playStart', { notation }))}
          </Fragment>
        ))}
      </Group>
    )
  }
  return (
    <Group gap="xs" wrap="nowrap" align="flex-start">
      <Box c={excitedColor} lh={0}>
        <ExcitedIcon size={20} aria-hidden />
      </Box>
      <Stack gap={2}>
        <Group gap="xs" wrap="nowrap" align="flex-start">
          <Text size="sm">
            {info.entry && info.exit ? (
              <Trans
                i18nKey="siteswap.info.excitedEntryExit"
                values={{ entry: info.entry, exit: info.exit }}
                components={{ term: <Term id="excited" />, throws }}
              />
            ) : (
              <Term id="excited">{i18next.t('common.excited')}</Term>
            )}
          </Text>
          {info.entry
            ? playButton(
                { notation: info.notation, entry: true },
                t('siteswap.info.playEntry', { entry: info.entry }),
              )
            : null}
        </Group>
        {info.direct_starts?.map(({ hands: [right, left], notation }) => (
          <Group key={notation} gap="xs">
            <Text size="sm" c="dimmed">
              <Trans
                i18nKey="siteswap.info.directStart"
                values={{ notation }}
                components={{ throws }}
              />
            </Text>
            <StartPosition right={right} left={left} rightFirst={!info.flags?.Sync} />
            {playButton({ notation }, t('siteswap.info.playStart', { notation }))}
          </Group>
        ))}
      </Stack>
    </Group>
  )
}

/** One of the counts read at a glance: the number large, its name below. */
function Fact({ value, children }: { value: ReactNode; children: ReactNode }) {
  return (
    <Stack gap={0} align="center">
      <Text size="lg" fw={600} component="div">
        {value}
      </Text>
      <Text size="xs" c="dimmed" component="div">
        {children}
      </Text>
    </Stack>
  )
}

/** Props as balls beside their number, max height, and the period with its full period. */
function FactTiles({ info }: { info: SiteswapInfo }) {
  const { t } = useTranslation()
  const full =
    info.full_period !== undefined &&
    info.full_period !== info.period &&
    !info.polyrhythm &&
    !isFractional(info)
      ? info.full_period
      : undefined
  return (
    <SimpleGrid cols={3} spacing="xs">
      <Fact
        value={
          <Group gap={6} wrap="nowrap" justify="center">
            {info.props !== undefined ? <PropCountIcon count={info.props} size={18} /> : null}
            {propsValue(info)}
          </Group>
        }
      >
        {noun('prop', 2, 'title')}
      </Fact>
      <Fact value={na_ize(info.max_height)}>{t('common.maxHeight')}</Fact>
      <Fact
        value={
          <>
            {periodValue(info)}
            {full !== undefined ? (
              <Text span c="dimmed" fw={500} inherit>
                {' / '}
                {full}
              </Text>
            ) : null}
          </>
        }
      >
        <Term id="period">{t('common.period')}</Term>
        {full !== undefined ? (
          <>
            {' / '}
            <Term id="full-period">{t('siteswap.info.fullShort')}</Term>
          </>
        ) : null}
      </Fact>
    </SimpleGrid>
  )
}

/**
 * A siteswap's facts, in the order a juggler reads them: whether it starts
 * from the base pattern or how to get in and out, its counts at a glance,
 * what it is made of, its states, then (one click away) its relatives and
 * notation. Shared by the Siteswap Info page and the trick page; without
 * `details`, a plain list of the main facts, as Markdown embeds show them.
 */
export function SiteswapInfoTable({
  info,
  typed,
  details = true,
  passing = true,
  onStateClick,
  activeState,
  onPlayStart,
  playingStart,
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
  /** Offers to play each way to start the pattern (the Info page's animations show it). */
  onPlayStart?: (start: PatternStart) => void
  /** The start being played, whose button shows it. */
  playingStart?: PatternStart | null
}) {
  const { t } = useTranslation()
  const [moreOpen, setMoreOpen] = useState(false)
  if (!details) return <SiteswapFactList info={info} typed={typed} />

  const fractional = isFractional(info)
  const notation = notationValue(info, typed)
  const composite = !info.is_prime && (info.composition?.length ?? 0) > 1
  const multiplex = (info.multiplex ?? 1) > 1

  const more = (
    <Stack gap={4}>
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
      {info.slides?.length ? (
        <Row
          label={info.flags?.Sync ? t('siteswap.info.slideAsync') : t('siteswap.info.slideSync')}
        >
          <PatternLinks patterns={info.slides} />
        </Row>
      ) : null}
      {/* A sprung pattern is the sprung version of an async one: (6x,2x)* of 3. */}
      {info.unsprung ? (
        <Row label={t('siteswap.info.sprung')} term="sprung">
          <SiteswapLink pattern={info.unsprung} />
        </Row>
      ) : null}
      <Row label={t('siteswap.info.writtenIn')}>
        <Value hint={notation.hint}>{notation.value}</Value>
      </Row>
    </Stack>
  )

  return (
    <Stack gap="sm">
      {fractional ? null : (
        <TransitionLine info={info} onPlayStart={onPlayStart} playingStart={playingStart} />
      )}
      <FactTiles info={info} />

      <Stack gap={4}>
        {/* The usual way to write it, when this is another: a rotation (144
            for 441), a repeat (531531 for 531), a sync pattern spelled out
            ((4,2x)(2x,4) for (4,2x)*); not another spelling ({444},{66}). */}
        {info.normalized && !info.is_normalized ? (
          <Row label={t('common.normalized')} term="normalized">
            <SiteswapLink pattern={info.normalized} />
          </Row>
        ) : null}
        {showsJugglers(info) ? (
          <Row label={t('siteswap.info.jugglers')}>
            <Value>{info.jugglers}</Value>
          </Row>
        ) : null}
        {/* A polyrhythm's rhythm, and on hover the same pattern in sync notation. */}
        {info.polyrhythm ? (
          <Row label={t('siteswap.info.polyrhythm')} term="polyrhythm">
            <Value
              hint={
                info.sync_notation
                  ? t('siteswap.info.syncNotation', { sync_notation: info.sync_notation })
                  : undefined
              }
            >
              {`${info.polyrhythm.fast}:${info.polyrhythm.slow}`}
            </Value>
          </Row>
        ) : null}
        {/* A sync pattern whose hands throw at two rates, written as the
            polyrhythm it is: (8,c)(0,0)(8,0)(0,c)(8,0)(0,0) as ({4,4,4},{6,6}). */}
        {info.polyrhythm_notation ? (
          <Row label={t('siteswap.info.asA')} term="polyrhythm">
            <SiteswapLink pattern={info.polyrhythm_notation} />
          </Row>
        ) : null}
        {fractional ? null : (
          <Row label={t('common.prime')} term="prime">
            <YesNo value={info.is_prime} />
          </Row>
        )}
        {composite ? (
          <Row label={t('siteswap.info.decomposition')} term="composite">
            <PatternLinks patterns={info.composition!} />
          </Row>
        ) : null}
        {/* An orbit is a pattern of its own: 51 of 531, (4,0)(0,0) of (4,2x)*. */}
        {info.site_orbits && info.site_orbits.length > 0 ? (
          <Row label={noun('orbit', 2, 'title')} term="orbit">
            <PatternLinks patterns={info.site_orbits} />
          </Row>
        ) : null}
        {multiplex ? (
          <Row label={t('common.multiplex')} term="multiplex">
            <Value>{info.multiplex}</Value>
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
      </Stack>

      {passing ? <PassingInfo info={info} /> : null}

      {/* Everything else at once, one click away. */}
      <Box>
        <Button
          variant="subtle"
          size="compact-sm"
          px={0}
          onClick={() => setMoreOpen((o) => !o)}
          aria-expanded={moreOpen}
        >
          {moreOpen ? t('common.showLess') : t('common.showMore')}
        </Button>
        <Collapse expanded={moreOpen}>
          <Box pt={4}>{more}</Box>
        </Collapse>
      </Box>
    </Stack>
  )
}

/**
 * The main facts as a plain list, for a Markdown embed: counts first, then
 * how to get in and out, then what the pattern is made of.
 */
function SiteswapFactList({ info, typed }: { info: SiteswapInfo; typed?: SiteswapInfo }) {
  const { t } = useTranslation()
  const fractional = isFractional(info)
  const notation = notationValue(info, typed)
  return (
    <Stack gap={4}>
      <Row label={noun('prop', 2, 'title')}>
        <Value>{propsValue(info)}</Value>
      </Row>
      {showsJugglers(info) || isPassingNotation(info) ? (
        <Row label={t('siteswap.info.jugglers')}>
          <Value>{na_ize(info.jugglers)}</Value>
        </Row>
      ) : null}
      <Row label={t('common.maxHeight')}>
        <Value>{na_ize(info.max_height)}</Value>
      </Row>
      <Row label={t('common.period')} term="period">
        <Value>{periodValue(info)}</Value>
      </Row>
      {!fractional && info.full_period !== undefined && info.full_period !== info.period ? (
        <Row label={t('siteswap.fullPeriod')} term="full-period">
          <Value>{info.full_period}</Value>
        </Row>
      ) : null}
      {fractional ? null : (
        <Row
          label={info.is_excited ? t('common.excited') : t('common.groundState')}
          term={info.is_excited ? 'excited' : 'ground-state'}
        >
          <YesNo value />
        </Row>
      )}
      {info.is_excited && info.entry ? (
        <Row label={t('siteswap.info.entry')}>
          <Value>{info.entry}</Value>
        </Row>
      ) : null}
      {info.is_excited && info.exit ? (
        <Row label={t('siteswap.info.exit')}>
          <Value>{info.exit}</Value>
        </Row>
      ) : null}
      {fractional ? null : (
        <Row label={t('common.prime')} term="prime">
          <YesNo value={info.is_prime} />
        </Row>
      )}
      {(info.multiplex ?? 1) > 1 ? (
        <Row label={t('common.multiplex')} term="multiplex">
          <Value>{info.multiplex}</Value>
        </Row>
      ) : null}
      {info.polyrhythm ? (
        <Row label={t('siteswap.info.polyrhythm')} term="polyrhythm">
          <Value
            hint={
              info.sync_notation
                ? t('siteswap.info.syncNotation', { sync_notation: info.sync_notation })
                : undefined
            }
          >
            {`${info.polyrhythm.fast}:${info.polyrhythm.slow}`}
          </Value>
        </Row>
      ) : null}
      <Row label={t('siteswap.info.writtenIn')}>
        <Value hint={notation.hint}>{notation.value}</Value>
      </Row>
    </Stack>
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
