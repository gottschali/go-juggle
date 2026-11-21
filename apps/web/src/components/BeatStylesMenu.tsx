import {
  ActionIcon,
  Button,
  Collapse,
  Group,
  Popover,
  ScrollArea,
  SegmentedControl,
  Stack,
  Text,
  Title,
  Tooltip,
  VisuallyHidden,
} from '@mantine/core'
import { useState, type ComponentType } from 'react'
import {
  DEFAULT_THROW_STYLE,
  HAND_STYLES,
  MULTIPLEX_STYLES,
  type HandStyle,
  type MultiplexStyle,
  type ThrowStyle,
} from '@gojuggle/animator-core'
import {
  BeatStylesIcon,
  ClawHandStyleIcon,
  InvertedHandStyleIcon,
  NormalHandStyleIcon,
  PenguinHandStyleIcon,
  ResetIcon,
} from '../icons'
import type { BeatThrow } from '../lib/beatThrows'

const HAND_LABELS: Record<HandStyle, string> = {
  normal: 'Normal',
  claw: 'Claw',
  penguin: 'Penguin',
  inverted: 'Inverted',
}
const HAND_ICONS: Record<HandStyle, ComponentType<{ size?: number }>> = {
  normal: NormalHandStyleIcon,
  claw: ClawHandStyleIcon,
  penguin: PenguinHandStyleIcon,
  inverted: InvertedHandStyleIcon,
}
const MULTIPLEX_LABELS: Record<MultiplexStyle, string> = {
  stacked: 'Stacked',
  side: 'Side by side',
}
const handData = HAND_STYLES.map((v) => {
  const Icon = HAND_ICONS[v]
  return {
    value: v,
    label: (
      <Group gap={4} justify="center" wrap="nowrap">
        <Icon size={14} />
        <span>{HAND_LABELS[v]}</span>
      </Group>
    ),
  }
})
// For the rows of each throw, which are too narrow for four labels: the icon alone,
// with the name in a tooltip and, hidden, for a screen reader.
const handIconData = HAND_STYLES.map((v) => {
  const Icon = HAND_ICONS[v]
  return {
    value: v,
    label: (
      <Tooltip label={HAND_LABELS[v]}>
        <Group justify="center" wrap="nowrap">
          <Icon size={16} />
          <VisuallyHidden>{HAND_LABELS[v]}</VisuallyHidden>
        </Group>
      </Tooltip>
    ),
  }
})
const multiplexData = MULTIPLEX_STYLES.map((v) => ({ value: v, label: MULTIPLEX_LABELS[v] }))

/**
 * The style of a pattern's throws: how a hand throws and catches (normal, claw,
 * penguin) and how a multiplex's props sit in it, for every throw and, when
 * asked for, for each throw on its own. A throw set to what all of them are is
 * not an exception, so changing the default moves it with the rest.
 *
 * The choices are segmented controls, not dropdowns, so the popover stays open
 * while they are edited (a dropdown's options are outside it, and clicking one
 * would close it).
 */
export function BeatStylesMenu({
  throws,
  style,
  onStyleChange,
  throwStyles,
  onThrowStylesChange,
}: {
  /** The throws of one full period of the pattern. */
  throws: BeatThrow[]
  /** How every throw is made, unless it has a style of its own. */
  style: ThrowStyle
  onStyleChange: (style: ThrowStyle) => void
  /** Per throw (by key), what differs from `style`. */
  throwStyles: Record<string, Partial<ThrowStyle>>
  onThrowStylesChange: (styles: Record<string, Partial<ThrowStyle>>) => void
}) {
  const anyMultiplex = throws.some((t) => t.multiplex)
  const exceptions = Object.keys(throwStyles).length
  // The per-throw styles are a lot of controls, so they stay folded away until
  // they are asked for or the pattern already has some.
  const [eachOpen, setEachOpen] = useState(exceptions > 0)
  const isDefault =
    exceptions === 0 &&
    style.throw === DEFAULT_THROW_STYLE.throw &&
    style.catch === DEFAULT_THROW_STYLE.catch &&
    style.multiplex === DEFAULT_THROW_STYLE.multiplex
  const setThrow = (key: string, patch: Partial<ThrowStyle>) => {
    const next = { ...throwStyles[key], ...patch }
    for (const k of Object.keys(next) as (keyof ThrowStyle)[]) {
      if (next[k] === style[k]) delete next[k]
    }
    const rest = Object.fromEntries(Object.entries(throwStyles).filter(([k]) => k !== key))
    onThrowStylesChange(Object.keys(next).length > 0 ? { ...rest, [key]: next } : rest)
  }
  const reset = () => {
    onStyleChange({ ...DEFAULT_THROW_STYLE })
    onThrowStylesChange({})
    setEachOpen(false)
  }
  return (
    <Popover width={320} position="bottom-end">
      <Tooltip label="Throw and catch styles">
        <Popover.Target>
          <ActionIcon size="lg" variant="default" aria-label="Throw and catch styles">
            <BeatStylesIcon size={18} />
          </ActionIcon>
        </Popover.Target>
      </Tooltip>
      <Popover.Dropdown mah="calc(100dvh - 140px)" style={{ overflowY: 'auto' }}>
        <Stack gap={8}>
          <Group justify="space-between" wrap="nowrap">
            <Title order={5}>{throws.length > 1 ? 'Every throw' : 'Throw and catch'}</Title>
            <Button
              size="compact-xs"
              variant="subtle"
              leftSection={<ResetIcon size={12} />}
              disabled={isDefault}
              onClick={reset}
            >
              Reset
            </Button>
          </Group>
          <Stack gap={2}>
            <Text size="xs">Throw</Text>
            <SegmentedControl
              size="xs"
              fullWidth
              aria-label="Throw style"
              value={style.throw}
              onChange={(v) => onStyleChange({ ...style, throw: v as HandStyle })}
              data={handData}
            />
          </Stack>
          <Stack gap={2}>
            <Text size="xs">Catch</Text>
            <SegmentedControl
              size="xs"
              fullWidth
              aria-label="Catch style"
              value={style.catch}
              onChange={(v) => onStyleChange({ ...style, catch: v as HandStyle })}
              data={handData}
            />
          </Stack>
          {anyMultiplex ? (
            <Stack gap={2}>
              <Text size="xs">Multiplex</Text>
              <SegmentedControl
                size="xs"
                fullWidth
                aria-label="Multiplex layout"
                value={style.multiplex}
                onChange={(v) => onStyleChange({ ...style, multiplex: v as MultiplexStyle })}
                data={multiplexData}
              />
            </Stack>
          ) : null}
          {throws.length > 1 ? (
            <>
              <Button
                size="compact-xs"
                variant="subtle"
                aria-expanded={eachOpen}
                onClick={() => setEachOpen((o) => !o)}
                style={{ alignSelf: 'flex-start' }}
              >
                {eachOpen ? 'Hide each throw' : 'Style each throw'}
                {exceptions > 0 ? ` (${exceptions} differ)` : ''}
              </Button>
              <Collapse expanded={eachOpen}>
                <ScrollArea.Autosize mah={320} type="auto">
                  <Stack gap={10} pr={8}>
                    {throws.map((t) => {
                      const own = throwStyles[t.key]
                      return (
                        <Stack key={t.key} gap={4}>
                          <Text size="xs" fw={600}>
                            {t.label}
                          </Text>
                          <Group gap={6} wrap="nowrap">
                            <Text size="xs" c="dimmed" w={40}>
                              Throw
                            </Text>
                            <SegmentedControl
                              size="xs"
                              style={{ flex: 1 }}
                              aria-label={`${t.label}: throw`}
                              value={own?.throw ?? style.throw}
                              onChange={(v) => setThrow(t.key, { throw: v as HandStyle })}
                              data={handIconData}
                            />
                          </Group>
                          <Group gap={6} wrap="nowrap">
                            <Text size="xs" c="dimmed" w={40}>
                              Catch
                            </Text>
                            <SegmentedControl
                              size="xs"
                              style={{ flex: 1 }}
                              aria-label={`${t.label}: catch`}
                              value={own?.catch ?? style.catch}
                              onChange={(v) => setThrow(t.key, { catch: v as HandStyle })}
                              data={handIconData}
                            />
                          </Group>
                          {t.multiplex ? (
                            <SegmentedControl
                              size="xs"
                              fullWidth
                              aria-label={`${t.label}: multiplex layout`}
                              value={own?.multiplex ?? style.multiplex}
                              onChange={(v) => setThrow(t.key, { multiplex: v as MultiplexStyle })}
                              data={multiplexData}
                            />
                          ) : null}
                        </Stack>
                      )
                    })}
                  </Stack>
                </ScrollArea.Autosize>
              </Collapse>
            </>
          ) : null}
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}
