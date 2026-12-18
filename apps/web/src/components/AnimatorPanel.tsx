import { useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Button, Group, Progress, Slider, Stack, Text } from '@mantine/core'
import { DownloadIcon } from '../icons'
import { useQuery } from '@tanstack/react-query'
import { siteswapQueries } from '../api/siteswap'
import { walkPattern, type PatternWalk, type StateGraphData } from '../lib/siteswapStateGraph'
import { buildLinks, reconcileNodes } from '../graph/renderers/reconcile'
import { forceLayout } from '../graph/layouts/force'
import { drawFrame } from '../graph/animation/CanvasAnimator'
import { downloadBlob, recordFrames } from '../graph/animation/record'
import { ForceExpertPanel } from '../graph/expert/ForceExpertPanel'
import { DEFAULT_FORCE_CONFIG, type ForceConfig } from '../graph/expert/ForceConfig'
import type { Positions } from '../graph/layouts/types'
import { PropsHeightInputs } from './PropsHeightInputs'
import { SiteswapPatternInput } from './SiteswapPatternInput'
import { inStateGraph, type SiteswapConstraints } from '../lib/siteswapCompletions'
import { warningColor } from '../colors'
import { useTranslation } from 'react-i18next'

const WIDTH = 640
const HEIGHT = 480

function settle(graph: StateGraphData, forceConfig: ForceConfig): Positions {
  const links = buildLinks(graph)
  const nodes = reconcileNodes([], graph)
  const handle = forceLayout.create(nodes, links, { width: WIDTH, height: HEIGHT })
  handle.setConfig(forceConfig, 0)
  const positions = handle.settle(300)
  handle.stop()
  return positions
}

export default function AnimatorPanel() {
  const { t } = useTranslation()
  const [propsValue, setPropsValue] = useState<number | string>(3)
  const [heightValue, setHeightValue] = useState<number | string>(5)
  const [pattern, setPattern] = useState('531')
  const [secondsPerThrow, setSecondsPerThrow] = useState(0.2)
  const [forceConfig, setForceConfig] = useState<ForceConfig>(DEFAULT_FORCE_CONFIG)
  const [recording, setRecording] = useState(false)
  const [progress, setProgress] = useState(0)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rafRef = useRef<number | undefined>(undefined)
  const startRef = useRef<number>(0)

  const propsNumber = Number(propsValue)
  const heightNumber = Number(heightValue)

  const graphQuery = useQuery({
    ...siteswapQueries.graph(propsNumber, heightNumber, 1),
    enabled: Number.isInteger(propsNumber) && Number.isInteger(heightNumber),
  })
  const graphResult = graphQuery.data ?? null

  // Suggest the plain patterns the graph has a walk for.
  const patternConstraints = useMemo(
    (): SiteswapConstraints => ({
      ...inStateGraph(propsNumber, heightNumber, graphResult),
      supports: [],
    }),
    [propsNumber, heightNumber, graphResult],
  )
  const walk = useMemo<PatternWalk | null>(() => {
    if (!graphResult || !pattern.trim()) return null
    return walkPattern(pattern.trim(), graphResult)
  }, [graphResult, pattern])

  const positions = useMemo<Positions | null>(() => {
    if (!graphResult) return null
    return settle(graphResult, forceConfig)
  }, [graphResult, forceConfig])

  // Live looping preview.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !graphResult || !walk || !positions) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const totalDuration = walk.edgeIds.length * secondsPerThrow
    startRef.current = performance.now()

    function tick(now: number) {
      const elapsed = (now - startRef.current) / 1000
      const t = totalDuration > 0 ? elapsed % totalDuration : 0
      drawFrame({
        ctx: ctx as CanvasRenderingContext2D,
        graph: graphResult as StateGraphData,
        positions: positions as Positions,
        walk: walk as PatternWalk,
        t,
        secondsPerThrow,
        width: WIDTH,
        height: HEIGHT,
      })
      rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
    return () => {
      if (rafRef.current !== undefined) cancelAnimationFrame(rafRef.current)
    }
  }, [graphResult, walk, positions, secondsPerThrow])

  async function handleDownload() {
    if (!graphResult || !walk || !positions) return
    setRecording(true)
    setProgress(0)
    try {
      const blob = await recordFrames({
        graph: graphResult,
        positions,
        walk,
        secondsPerThrow,
        width: WIDTH,
        height: HEIGHT,
        onProgress: (frame, total) => setProgress(Math.round((frame / total) * 100)),
      })
      downloadBlob(blob, `siteswap-${pattern.trim()}-frames.zip`)
    } finally {
      setRecording(false)
    }
  }

  return (
    <Stack gap="sm">
      <PropsHeightInputs
        propsValue={propsValue}
        heightValue={heightValue}
        onPropsChange={setPropsValue}
        onHeightChange={setHeightValue}
      />
      <SiteswapPatternInput
        label={t('animator.patternAnimate')}
        value={pattern}
        onChange={setPattern}
        constraints={patternConstraints}
      />

      <Stack gap={2}>
        <Text size="xs" c="dimmed">
          {t('animator.speedSecondsPerThrowS', {
            secondsPerThrow: secondsPerThrow.toFixed(2),
          })}
        </Text>
        <Slider
          min={0.15}
          max={0.5}
          step={0.01}
          value={secondsPerThrow}
          onChange={setSecondsPerThrow}
          label={null}
        />
      </Stack>

      {graphResult && !walk ? (
        <Alert color={warningColor} title={t('animator.cannotWalkPattern')}>
          {t('animator.enterValidTraceable')}
        </Alert>
      ) : null}

      <canvas
        ref={canvasRef}
        width={WIDTH}
        height={HEIGHT}
        style={{
          width: '100%',
          maxWidth: WIDTH,
          border: '1px solid var(--mantine-color-default-border)',
          borderRadius: 'var(--mantine-radius-md)',
          background: 'var(--mantine-color-body)',
        }}
      />

      <ForceExpertPanel value={forceConfig} onChange={setForceConfig} />

      <Group gap="sm" align="center">
        <Button
          leftSection={<DownloadIcon size={16} />}
          onClick={handleDownload}
          disabled={!walk || recording}
          loading={recording}
        >
          {t('animator.downloadPNGSequence')}
        </Button>
        {recording ? <Progress value={progress} w={120} size="sm" /> : null}
      </Group>
    </Stack>
  )
}
