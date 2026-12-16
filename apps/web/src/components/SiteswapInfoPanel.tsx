import { lowercaseFirst } from '../lib/translationText'
import { entityName } from '../lib/entityName'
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
import { SiteswapInfoTable } from './SiteswapInfoTable'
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
        {t('siteswapInfo.addToMyTricks', 'Add to my tricks')}
      </Button>
    )
  }
  if (tricks.length === 1) {
    return (
      <Tooltip
        label={t(
          'siteswapInfo.openTrickLabelYourTrickForThisPattern',
          'Open {{trickLabel}}, your trick for this pattern',
          { trickLabel: trickLabel(tricks[0]) },
        )}
      >
        <Button
          size="xs"
          variant="light"
          leftSection={<TrickLibraryIcon size={14} />}
          component={Link}
          to={trickHref(tricks[0].id)}
        >
          {t('siteswapInfo.inYourTricks', 'In your tricks')}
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
          {t('siteswapInfo.inYourTricksLength', 'In your tricks ({{length}})', {
            length: tricks.length,
          })}
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>
          {t('shared.yourNounForPattern', 'Your {{noun}} for this pattern', {
            noun: entityName('trick', 2),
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

  const query = useQuery({
    ...siteswapQueries.info(debouncedPattern.trim()),
    enabled: debouncedPattern.trim().length > 0,
  })

  const patternTrimmed = debouncedPattern.trim()
  const info = query.data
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
    enabled: !!info?.valid,
  })

  // Concise textual preview plus a link back to this pattern's info page,
  // and the still where there is one.
  const shareContent = () => {
    const traits = [
      t('siteswapInfo.naIzeProps', '{{na_ize}} props', { na_ize: na_ize(info!.props) }),
      t('siteswapInfo.periodNaIze', 'period {{na_ize}}', { na_ize: na_ize(info!.period) }),
      t('siteswapInfo.maxHeightNaIze', 'max height {{na_ize}}', {
        na_ize: na_ize(info!.max_height),
      }),
      info!.is_prime ? 'prime' : null,
      info!.is_excited ? 'excited' : 'ground state',
    ].filter(Boolean)
    const url = new URL(window.location.href)
    url.search = `?pattern=${encodeURIComponent(info!.notation)}`
    return {
      title: t('siteswapInfo.siteswapNotation', 'Siteswap {{notation}}', {
        notation: info!.notation,
      }),
      text: t(
        'siteswapInfo.siteswapNotationValTraits',
        'Siteswap {{notation}}{{val}}: {{traits}}',
        {
          notation: info!.notation,
          val: info!.name ? ` (${info!.name})` : '',
          traits: traits.join(', '),
        },
      ),
      url: url.toString(),
      files: shareImageQuery.data ? [shareImageQuery.data] : undefined,
    }
  }

  // Card representation (BCKS cards) works for both vanilla and multiplex
  // patterns, unlike the state graph above - it only fails for sync/passing
  // patterns, which cardsFromSiteswap reports as an error.
  const cardsQuery = useQuery({
    ...cardQueries.fromSiteswap(patternTrimmed),
    enabled: Boolean(info?.valid),
  })
  const cardsResult = cardsQuery.data ?? null

  return (
    <Stack gap="sm">
      <SiteswapPatternInput value={pattern} onChange={changePattern} />

      {query.isLoading ? (
        <Group gap="xs">
          <Loader />
          <Text size="sm">{t('siteswapInfo.loadingSiteswapInfo', 'Loading siteswap info...')}</Text>
        </Group>
      ) : null}

      {query.error instanceof Error ? (
        <Alert
          color={dangerColor}
          title={t('shared.unableToLoadNoun', 'Unable to load {{noun}}', {
            noun: t('siteswapInfo.siteswapInfoNoun', 'siteswap info'),
          })}
        >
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
                  {info.valid ? t('shared.valid', 'Valid') : t('siteswapInfo.invalid', 'Invalid')}
                </Term>
              </StatusMark>
              {/* The usual case goes without saying; the table below gives the normalized form. */}
              {info.normalized && info.normalized !== info.notation ? (
                <StatusMark>
                  {t('siteswapInfo.not', 'Not')}{' '}
                  <Term id="normalized">
                    {lowercaseFirst(t('shared.normalized', 'normalized'))}
                  </Term>
                </StatusMark>
              ) : null}
            </Group>
            {info.valid ? (
              <Group gap="xs" wrap="nowrap">
                <OpenPatternIn pattern={info.notation} without="info" />
                {meQuery.data ? <TrickLibraryButton notation={info.notation} /> : null}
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
            <Alert color={invalidColor} title={t('siteswapInfo.parsingError', 'Parsing error')}>
              {info.error}
            </Alert>
          ) : null}

          {!info.valid && vanillaThrows && !isValidVanilla(vanillaThrows) ? (
            <Stack gap={4}>
              <Text size="sm" c="dimmed">
                {t(
                  'siteswapInfo.throwsThatLandTogetherAreRedAndABeat',
                  'Throws that land together are red, and a beat nothing lands on is marked with a ?.',
                )}
              </Text>
              <SiteswapDiagram
                model={draftLadder(vanillaThrows)}
                hands={1}
                colorBy="height"
                problems={cycleProblems(vanillaThrows)}
              />
            </Stack>
          ) : null}

          <WithPatternPreview pattern={info.valid ? patternTrimmed : null}>
            <SiteswapInfoTable
              info={info}
              details={info.valid}
              onStateClick={canShowGraph ? showStateInGraph : undefined}
              activeState={highlightState}
            />
          </WithPatternPreview>

          {/* Full-page extras: the diagram of every valid pattern, sync, multiplex
              and passing too, as a line or as the permutation circle */}
          {info.valid ? (
            <>
              <Divider />
              <Stack gap="xs">
                <Title order={5}>{t('siteswapInfo.ladderDiagram', 'Ladder diagram')}</Title>
                <SiteswapDiagramCard pattern={patternTrimmed} />
              </Stack>
            </>
          ) : null}

          {/* Full-page: pattern state graph (read-only, with pattern highlighted) */}
          {canShowGraph ? (
            <>
              <Divider />
              <Stack gap="xs" ref={graphSectionRef}>
                <Group justify="space-between" align="center">
                  <Title order={5}>{t('shared.stateGraph', 'State graph')}</Title>
                  <Group gap="xs">
                    <SegmentedControl
                      size="xs"
                      value={graphMode}
                      onChange={(v) => void setGraphMode(v as 'full' | 'condensed')}
                      data={[
                        { label: t('siteswapInfo.condensed', 'Condensed'), value: 'condensed' },
                        { label: t('siteswapInfo.full', 'Full'), value: 'full' },
                      ]}
                    />
                  </Group>
                </Group>

                {graphMode === 'full' && largeGraphPending && graphSize ? (
                  <Alert
                    color={warningColor}
                    icon={<WarningIcon size={18} />}
                    title={t('siteswapInfo.thisGraphIsLarge', 'This graph is large')}
                  >
                    <Stack gap="xs" align="flex-start">
                      <Text size="sm">
                        {t(
                          'siteswapInfo.largeGraphDescription',
                          'A {{props}}-prop{{sync}} pattern with throws up to {{maxHeight}} has {{states}} states and {{transitions}} throws between them. Drawing them all can take a while and slow the page down.',
                          {
                            props: info.props,
                            sync: isSync ? ' synchronous' : '',
                            maxHeight: info.max_height,
                            states: graphSize.states.toLocaleString('en-US'),
                            transitions: graphSize.transitions.toLocaleString('en-US'),
                          },
                        )}
                      </Text>
                      <Button
                        size="xs"
                        variant="light"
                        color={warningColor}
                        onClick={() => setApprovedLargeGraph(graphKey)}
                      >
                        {t('siteswapInfo.showTheFullGraphAnyway', 'Show the full graph anyway')}
                      </Button>
                    </Stack>
                  </Alert>
                ) : graphQuery.data ? (
                  <JugglingLoaderSuspense
                    message={t('siteswapInfo.loadingStateGraph', 'Loading state graph...')}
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
                    {t('shared.couldNotComputeTheStateGraph', 'Could not compute the state graph:')}{' '}
                    {errorMessage(graphQuery.error)}
                  </Text>
                ) : (
                  <Group gap="xs">
                    <Loader />
                    <Text size="sm" c="dimmed">
                      {t('shared.computingStateGraph', 'Computing state graph...')}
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
                <Title order={5}>{t('shared.stateGraph', 'State graph')}</Title>
                <Text size="sm" c="dimmed">
                  {t(
                    'siteswapInfo.stateGraphIsNotAvailableFor',
                    'State graph is not available for',
                  )}{' '}
                  {isPolyrhythm
                    ? t('siteswapInfo.polyrhythms', 'polyrhythms')
                    : t('siteswapInfo.multiplexPatterns', 'multiplex patterns')}
                  .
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
                  <Title order={5}>{t('siteswapInfo.jugglingCards', 'Juggling cards')}</Title>
                  {!('error' in cardsResult) && (
                    <Anchor
                      component={Link}
                      to={`/apps/cards?pattern=${encodeURIComponent(patternTrimmed)}`}
                      size="xs"
                      c="dimmed"
                    >
                      {t('siteswapInfo.openInJugglingCards', 'Open in Juggling Cards')}
                    </Anchor>
                  )}
                </Group>
                {'error' in cardsResult ? (
                  <Text size="sm" c="dimmed">
                    {t(
                      'siteswapInfo.cardRepresentationIsNotAvailableForThis',
                      'Card representation is not available for this pattern ({{error}})',
                      { error: cardsResult.error },
                    )}
                  </Text>
                ) : (
                  <JugglingCardsDiagram cards={cardsResult.cards} cyclic numbered />
                )}
              </Stack>
            </>
          ) : null}

          {/* Full-page: our animator, for what it can draw; other sites' are in Open in */}
          {isAnimatable(info) ? (
            <>
              <Divider />
              <AnimatorSlot pattern={patternTrimmed} />
            </>
          ) : null}

          {/* Full-page: fun facts about the pattern, last */}
          {info.valid ? <SiteswapTrivia notation={info.notation} /> : null}
        </Stack>
      ) : null}
    </Stack>
  )
}
