import {
  Button,
  Card,
  Code,
  Group,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Text,
} from "@mantine/core";
import { ArrowsLeftRightIcon } from "@phosphor-icons/react/dist/icons/ArrowsLeftRight";
import { PlayIcon } from "@phosphor-icons/react/dist/icons/Play";
import { RepeatIcon } from "@phosphor-icons/react/dist/icons/Repeat";
import { SparkleIcon } from "@phosphor-icons/react/dist/icons/Sparkle";
import { StopIcon } from "@phosphor-icons/react/dist/icons/Stop";
import { useEffect, useState } from "react";
import {
  ballCount,
  canonicalRotation,
  canSwapSites,
  deriveSteps,
  fillGraph,
  idOf,
  isValidVanilla,
  makeNode,
  orbitsOf,
  repeatPattern,
  siteDistance,
  swapSites,
  withEdge,
  withNode,
  type DeriveStep,
  type PatternGraph,
} from "../lib/siteswapExplorer";
import { formatThrows, parseVanillaThrows } from "../lib/siteswapNotation";
import { OrbitCircle, type SwapAnimation } from "./OrbitCircle";
import { SiteswapArcTimeline } from "./SiteswapArcTimeline";
import { SiteswapExplorerGraph } from "./SiteswapExplorerGraph";
import { SiteswapPatternInput } from "./SiteswapPatternInput";

type ViewMode = "circle" | "arc";

interface Playback {
  steps: DeriveStep[];
  index: number;
  playing: boolean;
}

const SWAP_ANIM_MS = 460;
const SWAP_SETTLE_MS = 560;
const REPEAT_STEP_MS = 680;

function rootGraph(throws: number[]): PatternGraph {
  const canon = canonicalRotation(throws);
  return { nodes: { [idOf(canon)]: makeNode(canon) }, edges: [] };
}

/** Parses input as a valid vanilla siteswap; returns an error message otherwise. */
function parsePattern(input: string): { throws?: number[]; error?: string } {
  const throws = parseVanillaThrows(input);
  if (!throws) {
    return { error: "Only vanilla siteswaps are supported (digits 0-9, letters a-z)." };
  }
  if (!isValidVanilla(throws)) {
    return { error: `${formatThrows(throws)} is not a valid siteswap (landing collision).` };
  }
  return { throws };
}

export function SiteswapExplorerPanel() {
  const initial = [3];
  const [working, setWorking] = useState<number[]>(initial);
  const [rootThrows, setRootThrows] = useState<number[]>(initial);
  const [graph, setGraph] = useState<PatternGraph>(() => rootGraph(initial));
  const [currentId, setCurrentId] = useState(idOf(initial));
  const [selection, setSelection] = useState<number[]>([]);
  const [startInput, setStartInput] = useState("3");
  const [targetInput, setTargetInput] = useState("531");
  const [startError, setStartError] = useState("");
  const [message, setMessage] = useState("");
  const [view, setView] = useState<ViewMode>("circle");
  const [anim, setAnim] = useState<SwapAnimation | null>(null);
  const [animT, setAnimT] = useState(0);
  const [playback, setPlayback] = useState<Playback | null>(null);

  // Drive the swap animation with requestAnimationFrame.
  useEffect(() => {
    if (!anim) return;
    let raf: number;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / SWAP_ANIM_MS);
      setAnimT(t);
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        setAnim(null);
        setAnimT(0);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [anim]);

  const period = working.length;
  const balls = ballCount(working);
  const { orbits } = orbitsOf(working);
  const playing = playback?.playing ?? false;

  const pickSite = (site: number) => {
    if (playing) return;
    setSelection((sel) =>
      sel.includes(site)
        ? sel.filter((s) => s !== site)
        : sel.length < 2
          ? [...sel, site]
          : [sel[1], site],
    );
  };

  const [from, to] = selection.length === 2 ? selection : [null, null];
  const hasPair = from !== null && to !== null;
  const distance = hasPair ? siteDistance(period, from, to) : null;
  const swapPossible = hasPair && canSwapSites(working, from, to);
  const preview = swapPossible ? swapSites(working, from, to) : null;

  const applyStep = (before: string, result: number[], kind: "swap" | "repeat") => {
    const canon = canonicalRotation(result);
    const after = idOf(canon);
    setGraph((g) => ({
      nodes: withNode(g.nodes, canon),
      edges: withEdge(g.edges, before, after, kind),
    }));
    setWorking(result);
    setCurrentId(after);
    setSelection([]);
  };

  const doSwap = () => {
    if (!swapPossible) return;
    const fromThrows = working;
    applyStep(currentId, swapSites(working, from, to), "swap");
    setAnim({ from, to, fromThrows, key: `${currentId}-${from}-${to}-${Date.now()}` });
  };

  const doRepeat = (k: number) => {
    setAnim(null);
    applyStep(currentId, repeatPattern(working, k), "repeat");
  };

  const loadNode = (id: string) => {
    const node = graph.nodes[id];
    if (!node || playing) return;
    setWorking(node.throws);
    setCurrentId(id);
    setSelection([]);
    setAnim(null);
  };

  const setStart = () => {
    const { throws, error } = parsePattern(startInput);
    if (!throws) {
      setStartError(error!);
      return;
    }
    setStartError("");
    setMessage("");
    setPlayback(null);
    setAnim(null);
    const canon = canonicalRotation(throws);
    setRootThrows(canon);
    setGraph(rootGraph(canon));
    setWorking(canon);
    setCurrentId(idOf(canon));
    setSelection([]);
  };

  const doDerive = () => {
    const { throws, error } = parsePattern(targetInput);
    if (!throws) {
      setMessage(error!);
      return;
    }
    const result = deriveSteps(throws, rootThrows);
    if (result.error) {
      setMessage(result.error);
      return;
    }
    const steps = result.steps!;
    setGraph((g) => {
      let nodes = g.nodes;
      let edges = g.edges;
      for (const step of steps) {
        nodes = withNode(nodes, step.after);
        edges = withEdge(edges, idOf(step.before), idOf(step.after), step.type);
      }
      return { nodes, edges };
    });
    setWorking(rootThrows);
    setCurrentId(idOf(rootThrows));
    setSelection([]);
    setAnim(null);
    setMessage(`${formatThrows(canonicalRotation(throws))}: ${steps.length} step${steps.length !== 1 ? "s" : ""}`);
    setPlayback({ steps, index: 0, playing: true });
  };

  const stopPlayback = () => setPlayback((p) => (p ? { ...p, playing: false } : null));

  // Replay the derivation step by step: repeats jump, swaps animate. Every
  // state update runs from a timer so the effect body itself stays pure.
  useEffect(() => {
    if (!playback?.playing || playback.index >= playback.steps.length) return;
    const step = playback.steps[playback.index];
    // Advancing past the last step ends the playback.
    const advance = (p: Playback | null) =>
      p && { ...p, index: p.index + 1, playing: p.index + 1 < p.steps.length };
    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms));
    if (step.type === "repeat") {
      at(0, () => {
        setWorking(step.after);
        setCurrentId(idOf(step.after));
        setSelection([]);
        setAnim(null);
      });
      at(REPEAT_STEP_MS, () => setPlayback(advance));
    } else {
      at(0, () => {
        setWorking(step.before);
        setCurrentId(idOf(step.before));
        setSelection([step.from, step.to]);
        setAnim(null);
      });
      at(SWAP_ANIM_MS, () => {
        setAnim({
          from: step.from,
          to: step.to,
          fromThrows: step.before,
          key: `playback-${playback.index}-${Date.now()}`,
        });
        setWorking(swapSites(step.before, step.from, step.to));
      });
      at(SWAP_ANIM_MS + SWAP_SETTLE_MS, () => {
        setWorking(step.after);
        setCurrentId(idOf(step.after));
        setSelection([]);
        setPlayback(advance);
      });
    }
    return () => timers.forEach(clearTimeout);
  }, [playback?.index, playback?.playing]); // eslint-disable-line react-hooks/exhaustive-deps

  const doFill = () => {
    setPlayback(null);
    setAnim(null);
    const { graph: filled, skippedPeriods, cap } = fillGraph(graph, rootThrows);
    setGraph(filled);
    setMessage(
      `Filled periods up to ${cap}: ${Object.keys(filled.nodes).length} patterns, ${filled.edges.length} edges` +
        (skippedPeriods.length ? ` (skipped ${skippedPeriods.join(", ")}: too large)` : ""),
    );
  };

  const swapHint = () => {
    if (playing) {
      return (
        <Text size="xs" c="orange" component="span">
          Playing step {Math.min(playback!.index + 1, playback!.steps.length)} of {playback!.steps.length}...
        </Text>
      );
    }
    if (selection.length === 0) return "Pick the anchor site, then the target site.";
    if (selection.length === 1) return "Now pick the target site (forward from the anchor).";
    if (swapPossible) {
      return (
        <Text size="xs" component="span">
          Site {from} to {to} (distance {distance}) gives{" "}
          <Code fw={700}>{formatThrows(canonicalRotation(preview!))}</Code>
        </Text>
      );
    }
    return (
      <Text size="xs" c="red" component="span">
        The throw at site {from} is {working[from!]}, too low to reach {distance} sites forward.
      </Text>
    );
  };

  return (
    <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="md">
      <Card withBorder padding="md">
        <Stack gap="sm">
          <Group justify="space-between" align="baseline">
            <Text size="sm" fw={600} tt="uppercase" c="dimmed">
              Workbench
            </Text>
            <Code fz="xl" fw={700}>
              {formatThrows(working)}
            </Code>
          </Group>
          <Group justify="space-between">
            <Text size="xs" c="dimmed" ff="monospace">
              {balls} balls · period {period} · {orbits.length} orbit{orbits.length !== 1 ? "s" : ""}
            </Text>
            <SegmentedControl
              size="xs"
              value={view}
              onChange={(v) => setView(v as ViewMode)}
              data={[
                { value: "circle", label: "Orbit circle" },
                { value: "arc", label: "Arc timeline" },
              ]}
            />
          </Group>

          {view === "circle" ? (
            <OrbitCircle
              throws={working}
              selection={selection}
              onPickSite={pickSite}
              anim={anim}
              animT={animT}
            />
          ) : (
            <SiteswapArcTimeline
              throws={working}
              selection={selection}
              onPickSite={pickSite}
              anim={anim}
              animT={animT}
            />
          )}

          <Group gap={6} justify="center">
            {working.map((height, site) => (
              <Button
                key={site}
                size="compact-md"
                variant={selection.includes(site) ? "filled" : "default"}
                ff="monospace"
                onClick={() => pickSite(site)}
              >
                {formatThrows([height])}
              </Button>
            ))}
          </Group>

          <Card withBorder padding="sm" bg="var(--mantine-color-default)">
            <Stack gap="xs">
              <Group gap={6} wrap="nowrap" align="flex-start">
                <ArrowsLeftRightIcon size={14} style={{ flexShrink: 0, marginTop: 2 }} />
                <Text size="xs" c="dimmed" component="div">
                  {swapHint()}
                </Text>
              </Group>
              <Button
                fullWidth
                color="teal"
                disabled={!swapPossible || playing}
                onClick={doSwap}
              >
                Switch landing sites
              </Button>
            </Stack>
          </Card>
          <Text size="xs" c="dimmed">
            Order matters: in <Code>42</Code>, swapping site 0 to 1 gives <Code>33</Code>,
            while 1 to 0 gives <Code>51</Code>.
          </Text>

          <Group gap="xs" align="flex-end">
            <Text size="xs" c="dimmed" style={{ alignSelf: "center" }}>
              <RepeatIcon size={13} style={{ verticalAlign: "-2px" }} /> repeat
            </Text>
            <Button size="compact-sm" variant="default" disabled={playing} onClick={() => doRepeat(2)}>
              x2
            </Button>
            <Button size="compact-sm" variant="default" disabled={playing} onClick={() => doRepeat(3)}>
              x3
            </Button>
            <Group gap="xs" align="flex-end" ml="auto">
              <SiteswapPatternInput
                value={startInput}
                onChange={setStartInput}
                label="Start pattern"
              />
              <Button variant="default" onClick={setStart}>
                Restart
              </Button>
            </Group>
          </Group>
          {startError ? (
            <Text size="xs" c="red">
              {startError}
            </Text>
          ) : null}
        </Stack>
      </Card>

      <Card withBorder padding="md">
        <Stack gap="sm" h="100%">
          <Group justify="space-between" align="baseline">
            <Text size="sm" fw={600} tt="uppercase" c="dimmed">
              Pattern graph
            </Text>
            <Text size="xs" c="dimmed">
              period right, excitedness down
            </Text>
          </Group>

          <Group gap="xs" align="flex-end">
            <SiteswapPatternInput
              value={targetInput}
              onChange={setTargetInput}
              label="Derive target"
            />
            {playing ? (
              <Button color="red" leftSection={<StopIcon size={13} />} onClick={stopPlayback}>
                Stop
              </Button>
            ) : (
              <Button leftSection={<PlayIcon size={13} />} onClick={doDerive}>
                Derive
              </Button>
            )}
            <Button
              variant="light"
              color="grape"
              leftSection={<SparkleIcon size={13} />}
              disabled={playing}
              onClick={doFill}
              ml="auto"
            >
              Fill graph
            </Button>
          </Group>
          {message ? (
            <Text size="xs" c="dimmed" ff="monospace">
              {message}
            </Text>
          ) : null}

          <Card withBorder padding={0} style={{ flex: 1, minHeight: 420 }}>
            <SiteswapExplorerGraph
              nodes={graph.nodes}
              edges={graph.edges}
              currentId={currentId}
              onSelectNode={loadNode}
            />
          </Card>
          <Group gap="md">
            <Text size="xs" c="dimmed" ff="monospace">
              <span
                style={{
                  display: "inline-block",
                  width: 16,
                  borderTop: "1px solid var(--mantine-color-dimmed)",
                  verticalAlign: "middle",
                  marginRight: 4,
                }}
              />
              swap
            </Text>
            <Text size="xs" c="dimmed" ff="monospace">
              <span
                style={{
                  display: "inline-block",
                  width: 16,
                  borderTop: "1px dashed var(--mantine-color-dimmed)",
                  verticalAlign: "middle",
                  marginRight: 4,
                }}
              />
              repeat
            </Text>
            <Text size="xs" c="dimmed" ff="monospace" ml="auto">
              {Object.keys(graph.nodes).length} patterns
            </Text>
          </Group>
        </Stack>
      </Card>
    </SimpleGrid>
  );
}
