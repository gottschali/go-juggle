import { lowercaseFirst, loadingText, failedText } from '../lib/translationText'
import { noun } from '../lib/noun'
import {
  Alert,
  Anchor,
  Button,
  Divider,
  Group,
  Loader,
  Menu,
  SegmentedControl,
  Stack,
  Text,
  Title,
  Tooltip,
} from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import {
  AddIcon,
  DropdownIcon,
  InvalidIcon,
  TrickLibraryIcon,
  ValidIcon,
  WarningIcon,
} from '../icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { lazy, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useUrlState } from '../lib/urlState'
import { siteswapQueries } from '../api/siteswap'
import { createTrick, trickLabel, trickQueries } from '../api/tricks'
import { uuidv7 } from '../lib/uuid'
import { isLargeStateGraph, stateGraphSize, syncStateGraphSize } from '../lib/stateGraphSize'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { cardQueries } from '../lib/jugglingCardsSiteswap'
import { isAnimatable, previewQueries } from '../lib/patternPreview'
import { orbitsOfRotation } from '../lib/orbitColors'
import { isSameSiteswap, parseVanillaThrows } from '../lib/siteswapNotation'
import { cycleProblems, isValidVanilla } from '../lib/siteswapExplorer'
import { trickHref } from '../lib/routes'
import { AnimatorSlot } from './AnimatorSlot'
import { OpenPatternIn } from './OpenPatternIn'
import { WithPatternPreview } from './PatternPreview'
import { JugglingCardsDiagram } from './JugglingCardDiagram'
import { JugglingLoaderSuspense } from './JugglingLoader'
import { ShareButton } from './ShareButton'
import { SiteswapDiagram } from './SiteswapDiagram'
import { SiteswapDiagramCard } from './SiteswapDiagramCard'
import { draftLadder } from '../lib/ladderDraft'
import { SiteswapPatternInput } from './SiteswapPatternInput'
import { SiteswapInfoTable, type PatternStart } from './SiteswapInfoTable'
import { SiteswapTrivia } from './SiteswapTrivia'
import { Term } from './Term'
import { dangerColor, invalidColor, validColor, warningColor } from '../colors'
import { errorMessage } from '../api/auth'
import { StatusMark } from './StatusMark'
import { useTranslation } from 'react-i18next'

const SiteswapStateGraph = lazy(() =>
  import('./SiteswapStateGraph').then((m) => ({ default: m.SiteswapStateGraph })),
)

const na_ize = (value?: string | number | boolean) =>
  value === undefined ? 'n/a' : value.toString()

/**
 * The pattern in the signed-in user's trick library: a button to add it
 * when they have no trick for it, else the way to their trick (a menu when
 * they keep it more than once, in any rotation). The info page is about
 * the pattern; the trick page is where their practice of it lives, so this
 * is the one way across.
 */
function TrickLibraryButton({ notation }: { notation: string }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const tricksQuery = useQuery(trickQueries.list())
  const add = useMutation({
    mutationFn: () => createTrick(uuidv7(), { siteswap: notation }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: trickQueries.all() }),
    meta: { showsError: true },
  })
  if (!tricksQuery.data) return null
  const tricks = tricksQuery.data.filter((t) => t.siteswap && isSameSiteswap(t.siteswap, notation))
  if (tricks.length === 0) {
    return (
      <Button
        size="xs"
        variant="light"
        leftSection={<AddIcon size={14} />}
        onClick={() => add.mutate()}
        loading={add.isPending}
      >
        {t('siteswap.info.addTricks')}
      </Button>
    )
  }
  if (tricks.length === 1) {
    return (
      <Tooltip
        label={t('siteswap.info.openTrickLabelTrick', { trickLabel: trickLabel(tricks[0]) })}
      >
        <Button
          size="xs"
          variant="light"
          leftSection={<TrickLibraryIcon size={14} />}
          component={Link}
          to={trickHref(tricks[0].id)}
        >
          {t('siteswap.info.tricks')}
        </Button>
      </Tooltip>
    )
  }
  return (
    <Menu position="bottom-end">
      <Menu.Target>
        <Button
          size="xs"
          variant="light"
          leftSection={<TrickLibraryIcon size={14} />}
          rightSection={<DropdownIcon size={12} />}
        >
          {t('siteswap.info.tricksLength', {
            length: tricks.length,
          })}
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>
          {t('siteswap.nounPattern', {
            noun: noun('trick', 2),
          })}
        </Menu.Label>
        {tricks.map((t) => (
          <Menu.Item key={t.id} component={Link} to={trickHref(t.id)}>
            {trickLabel(t)}
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  )
}

export default function SiteswapInfoPanel() {
  const { t } = useTranslation()
  // The pattern, the graph's mode and the state pointed out in it are in the
  // address, so back, a reload and a shared link come back to the same view.
  const [pattern, setPattern] = useUrlState('pattern', '531')
  const [debouncedPattern] = useDebouncedValue(pattern, 350)
  // Condensed (the pattern's own states) by default: the full graph grows
  // combinatorially with props and height.
  const [graphMode, setGraphMode] = useUrlState('infoGraph')
  // The start the preview and the animator play, of the pattern it was pressed on.
  const [start, setStart] = useState<{
    of: string
    begin: PatternStart
    play: number
    starting: boolean
  } | null>(null)
  const plays = useRef(0)
  // The props/height whose large full graph the user asked to see anyway.
  const [approvedLargeGraph, setApprovedLargeGraph] = useState<string | null>(null)
  const meQuery = useCurrentUser()
  // A state picked from the States row, pointed out in the state graph; a
  // new pattern lets it go.
  const [pickedState, setPickedState] = useUrlState('infoState')
  const changePattern = (next: string) => {
    void setPattern(next)
    void setPickedState(null)
  }
  const graphSectionRef = useRef<HTMLDivElement>(null)

  // A pattern typed in Prechac notation that a siteswap writes too shows as
  // that siteswap, whose page has the passing details; the typed pattern
  // stays what is added to the trick library (ADR 0012).
  const typedPattern = debouncedPattern.trim()
  const typedQuery = useQuery({
    ...siteswapQueries.info(typedPattern),
    enabled: typedPattern.length > 0,
  })
  const typed = typedQuery.data
  const patternTrimmed = typed?.as_siteswap || typedPattern
  const query = useQuery({
    ...siteswapQueries.info(patternTrimmed),
    enabled: patternTrimmed.length > 0,
  })
  const info = query.data
  // Jugglers a fraction of a beat apart: only Prechac notation writes them,
  // so they have their facts but nothing drawn over time yet.
  const drawable = !(info?.flags?.Prechac && !info.as_siteswap)
  // Another pattern has its own starts, and coming back is not pressing play.
  if (start && start.of !== patternTrimmed) setStart(null)
  const playedStart = start?.of === patternTrimmed ? start : null
  // A start's balls keep the colors they have in the ladder diagram.
  const { data: ownLadder } = useQuery({
    ...siteswapQueries.ladder(patternTrimmed, 'full'),
    enabled: playedStart !== null,
  })
  const { data: startLadder } = useQuery({
    ...siteswapQueries.ladder(playedStart?.begin.notation ?? '', 'full'),
    enabled: playedStart !== null,
  })
  const orbitOrder = useMemo(
    () => (ownLadder && startLadder ? orbitsOfRotation(ownLadder, startLadder) : undefined),
    [ownLadder, startLadder],
  )
  // Permutation circle is client-side and vanilla-only. Validity comes from
  // the WASM info result; this only extracts the numeric throws for drawing.
  const vanillaThrows = useMemo(() => parseVanillaThrows(patternTrimmed), [patternTrimmed])
  // The state graph view has one prop per position, so it cannot represent
  // multiplex patterns like [33] (props > height, or multiple props per
  // position). Vanilla patterns always report multiplex === 1. A solo sync
  // pattern has a graph of its own, of states with a row per hand; passing
  // patterns and polyrhythms have none (yet).
  const isMultiplex = (info?.multiplex ?? 1) > 1
  const isPolyrhythm = Boolean(info?.flags?.Polyrhythm)
  const isSync = Boolean(info?.flags?.Sync)
  const canShowGraph =
    info?.valid &&
    !isMultiplex &&
    !isPolyrhythm &&
    (info.jugglers ?? 1) === 1 &&
    typeof info.props === 'number' &&
    typeof info.max_height === 'number' &&
    // Guard the WASM graph enumeration against combinatorial blow-up.
    info.props <= 20 &&
    info.max_height <= 20

  const graphSize = canShowGraph
    ? (isSync ? syncStateGraphSize : stateGraphSize)(info.props!, info.max_height!)
    : null
  const graphKey = `${isSync ? 'sync/' : ''}${info?.props}/${info?.max_height}`
  const largeGraphPending = Boolean(
    graphSize && isLargeStateGraph(graphSize) && approvedLargeGraph !== graphKey,
  )
  // Only once the full graph is shown, and for a large one only once asked for.
  const fullGraphEnabled = Boolean(canShowGraph) && graphMode === 'full' && !largeGraphPending
  const vanillaGraphQuery = useQuery({
    ...siteswapQueries.graph(info?.props ?? 0, info?.max_height ?? 0, 1),
    enabled: fullGraphEnabled && !isSync,
  })
  const syncGraphQuery = useQuery({
    ...siteswapQueries.syncGraph(info?.props ?? 0, info?.max_height ?? 0),
    enabled: fullGraphEnabled && isSync,
  })
  const fullGraphQuery = isSync ? syncGraphQuery : vanillaGraphQuery
  const patternGraphQuery = useQuery({
    ...siteswapQueries.patternGraph(patternTrimmed),
    enabled: Boolean(canShowGraph) && graphMode === 'condensed',
  })
  const graphQuery = graphMode === 'full' ? fullGraphQuery : patternGraphQuery

  const highlightState = pickedState || null
  const showStateInGraph = (state: string) => {
    if (state === highlightState) {
      void setPickedState(null)
      return
    }
    void setPickedState(state)
    // A large full graph waiting for approval draws nothing; the condensed
    // one always has the pattern's states.
    if (graphMode === 'full' && largeGraphPending) void setGraphMode('condensed')
    graphSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  // Build the "open in graph explorer" URL with props and height pre-filled.
  // The explorer draws one-handed graphs only, so a sync pattern has none.
  const explorerUrl = isSync
    ? undefined
    : canShowGraph
      ? `/apps/graph?props=${info!.props}&height=${info!.max_height}`
      : '/apps/graph'

  // A still of the pattern for the share to attach, built ahead of the click.
  const shareImageQuery = useQuery({
    ...previewQueries.image(patternTrimmed, info?.notation, info?.name ?? undefined),
    enabled: !!info?.valid && drawable,
  })

  // Concise textual preview plus a link back to this pattern's info page,
  // and the still where there is one.
  const shareContent = () => {
    const traits = [
      t('siteswap.info.naIzeProps', { na_ize: na_ize(info!.props) }),
      t('siteswap.info.periodNaIze', { na_ize: na_ize(info!.period) }),
      t('siteswap.info.maxHeightNa', {
        na_ize: na_ize(info!.max_height),
      }),
      info!.is_prime ? lowercaseFirst(t('common.prime')) : null,
      info!.is_excited
        ? lowercaseFirst(t('common.excited'))
        : lowercaseFirst(t('common.groundState')),
    ].filter(Boolean)
    const url = new URL(window.location.href)
    url.search = `?pattern=${encodeURIComponent(info!.notation)}`
    return {
      title: t('siteswap.info.notation', {
        notation: info!.notation,
      }),
      text: t('siteswap.info.notationVal', {
        notation: info!.notation,
        val: info!.name ? ` (${info!.name})` : '',
        traits: traits.join(', '),
      }),
      url: url.toString(),
      files: shareImageQuery.data ? [shareImageQuery.data] : undefined,
    }
  }

  // Card representation (BCKS cards) works for both vanilla and multiplex
  // patterns, unlike the state graph above - it only fails for sync/passing
  // patterns, which cardsFromSiteswap reports as an error.
  const cardsQuery = useQuery({
    ...cardQueries.fromSiteswap(patternTrimmed),
    enabled: Boolean(info?.valid) && drawable,
  })
  const cardsResult = cardsQuery.data ?? null

  return (
    <Stack gap="sm">
      <SiteswapPatternInput value={pattern} onChange={changePattern} />

      {query.isLoading ? (
        <Group gap="xs">
          <Loader />
          <Text size="sm">{loadingText(t('siteswap.info.info'))}</Text>
        </Group>
      ) : null}

      {query.error instanceof Error ? (
        <Alert color={dangerColor} title={failedText('load', t('siteswap.info.info'))}>
          {query.error.message}
        </Alert>
      ) : null}

      {info ? (
        <Stack gap="xs">
          {/* On a phone the actions wrap to a line of their own, so the marks keep
              their place beside the notation instead of being squeezed. */}
          <Group gap="xs" justify="space-between">
            <Group gap="xs" wrap="nowrap">
              <Text fw={600}>{info.notation}</Text>
              <StatusMark
                icon={info.valid ? ValidIcon : InvalidIcon}
                color={info.valid ? validColor : invalidColor}
              >
                <Term id="valid">
                  {info.valid ? t('common.valid') : t('siteswap.info.invalid')}
                </Term>
              </StatusMark>
              {/* The usual case goes without saying; the table below gives the normalized form. */}
              {info.normalized && !info.is_normalized ? (
                <StatusMark>
                  {t('siteswap.info.not')}{' '}
                  <Term id="normalized">{lowercaseFirst(t('common.normalized'))}</Term>
                </StatusMark>
              ) : null}
            </Group>
            {info.valid ? (
              <Group gap="xs" wrap="nowrap">
                <OpenPatternIn pattern={info.notation} without="info" />
                {meQuery.data ? (
                  <TrickLibraryButton
                    notation={typed?.as_siteswap ? typed.notation : info.notation}
                  />
                ) : null}
                <ShareButton content={shareContent} size={22} />
              </Group>
            ) : null}
          </Group>

          {info.name ? (
            <Text size="sm" c="dimmed" fs="italic">
              {info.name}
            </Text>
          ) : null}

          {!info.valid && info.error ? (
            <Alert color={invalidColor} title={t('siteswap.info.parsingError')}>
              {info.error}
            </Alert>
          ) : null}

          {!info.valid && vanillaThrows && !isValidVanilla(vanillaThrows) ? (
            <Stack gap={4}>
              <Text size="sm" c="dimmed">
                {t('siteswap.info.throwsLandTogether')}
              </Text>
              <SiteswapDiagram
                model={draftLadder(vanillaThrows)}
                hands={1}
                colorBy="height"
                problems={cycleProblems(vanillaThrows)}
              />
            </Stack>
          ) : null}

          {/* An invalid pattern has no facts to list: the header says so, and
              the parse error or the ladder above shows why. */}
          {info.valid ? (
            <WithPatternPreview
              pattern={drawable ? (playedStart?.begin.notation ?? patternTrimmed) : null}
              start={playedStart?.play}
              entry={playedStart?.begin.entry}
              onStarted={() => setStart((s) => (s?.starting ? { ...s, starting: false } : s))}
              orbitOrder={orbitOrder}
            >
              <SiteswapInfoTable
                info={info}
                typed={typed?.as_siteswap ? typed : undefined}
                onStateClick={canShowGraph ? showStateInGraph : undefined}
                activeState={highlightState}
                playingStart={playedStart?.starting ? playedStart.begin : null}
                onPlayStart={
                  drawable
                    ? (begin) =>
                        setStart({
                          of: patternTrimmed,
                          begin,
                          play: ++plays.current,
                          starting: true,
                        })
                    : undefined
                }
              />
            </WithPatternPreview>
          ) : null}

          {/* Full-page extras: the diagram of every valid pattern, sync, multiplex
              and passing too, as a line or as the permutation circle */}
          {info.valid ? (
            <>
              <Divider />
              <Stack gap="xs">
                {drawable ? (
                  <SiteswapDiagramCard pattern={patternTrimmed} withTitle />
                ) : (
                  <>
                    <Title order={5}>{t('siteswap.info.ladderDiagram')}</Title>
                    <Text size="sm" c="dimmed">
                      {t('siteswap.info.prechacNoLadder')}
                    </Text>
                  </>
                )}
              </Stack>
            </>
          ) : null}

          {/* Full-page: our animator below the ladder, for what it can draw; other sites' are in Open in */}
          {isAnimatable(info) ? (
            <>
              <Divider />
              <AnimatorSlot
                pattern={playedStart?.begin.notation ?? patternTrimmed}
                start={playedStart?.play}
                entry={playedStart?.begin.entry}
                orbitOrder={orbitOrder}
              />
            </>
          ) : null}

          {/* Full-page: pattern state graph (read-only, with pattern highlighted) */}
          {canShowGraph ? (
            <>
              <Divider />
              <Stack gap="xs" ref={graphSectionRef}>
                <Group justify="space-between" align="center">
                  <Title order={5}>{t('common.stateGraph')}</Title>
                  <Group gap="xs">
                    <SegmentedControl
                      size="xs"
                      value={graphMode}
                      onChange={(v) => void setGraphMode(v as 'full' | 'condensed')}
                      data={[
                        { label: t('siteswap.info.condensed'), value: 'condensed' },
                        { label: t('siteswap.info.full'), value: 'full' },
                      ]}
                    />
                  </Group>
                </Group>

                {graphMode === 'full' && largeGraphPending && graphSize ? (
                  <Alert
                    color={warningColor}
                    icon={<WarningIcon size={18} />}
                    title={t('siteswap.info.graphLarge')}
                  >
                    <Stack gap="xs" align="flex-start">
                      <Text size="sm">
                        {t('siteswap.info.propsPropSync', {
                          props: info.props,
                          sync: isSync ? ' synchronous' : '',
                          maxHeight: info.max_height,
                          states: graphSize.states.toLocaleString('en-US'),
                          transitions: graphSize.transitions.toLocaleString('en-US'),
                        })}
                      </Text>
                      <Button
                        size="xs"
                        variant="light"
                        color={warningColor}
                        onClick={() => setApprovedLargeGraph(graphKey)}
                      >
                        {t('siteswap.info.showFullGraph')}
                      </Button>
                    </Stack>
                  </Alert>
                ) : graphQuery.data ? (
                  <JugglingLoaderSuspense
                    message={loadingText(lowercaseFirst(t('common.stateGraph')))}
                  >
                    <SiteswapStateGraph
                      data={graphQuery.data}
                      patternView={patternTrimmed}
                      highlightState={highlightState}
                      exploreHref={explorerUrl}
                    />
                  </JugglingLoaderSuspense>
                ) : graphQuery.isError ? (
                  <Text size="sm" c={dangerColor}>
                    {t('common.computeStateFailed')} {errorMessage(graphQuery.error)}
                  </Text>
                ) : (
                  <Group gap="xs">
                    <Loader />
                    <Text size="sm" c="dimmed">
                      {t('common.computingStateGraph')}
                    </Text>
                  </Group>
                )}
              </Stack>
            </>
          ) : null}

          {/* No state graph for multiplex patterns and polyrhythms: say so */}
          {info.valid && (isMultiplex || isPolyrhythm) ? (
            <>
              <Divider />
              <Stack gap="xs">
                <Title order={5}>{t('common.stateGraph')}</Title>
                <Text size="sm" c="dimmed">
                  {isPolyrhythm
                    ? t('siteswap.info.noStateGraphPolyrhythm')
                    : t('siteswap.info.noStateGraphMultiplex')}
                </Text>
              </Stack>
            </>
          ) : null}

          {/* Full-page: juggling card (BCKS) representation, vanilla or multiplex */}
          {info.valid && cardsResult ? (
            <>
              <Divider />
              <Stack gap="xs">
                <Group justify="space-between" align="center">
                  <Title order={5}>{t('siteswap.info.jugglingCards')}</Title>
                  {!('error' in cardsResult) && (
                    <Anchor
                      component={Link}
                      to={`/apps/cards?pattern=${encodeURIComponent(patternTrimmed)}`}
                      size="xs"
                      c="dimmed"
                    >
                      {t('siteswap.info.openJugglingCards')}
                    </Anchor>
                  )}
                </Group>
                {'error' in cardsResult ? (
                  <Text size="sm" c="dimmed">
                    {t('siteswap.info.cardRepresentationNot', { error: cardsResult.error })}
                  </Text>
                ) : (
                  <JugglingCardsDiagram cards={cardsResult.cards} cyclic numbered />
                )}
              </Stack>
            </>
          ) : null}

          {/* Full-page: fun facts about the pattern, last */}
          {info.valid ? <SiteswapTrivia notation={info.notation} /> : null}
        </Stack>
      ) : null}
    </Stack>
  )
}
