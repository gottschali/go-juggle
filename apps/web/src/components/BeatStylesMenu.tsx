import {
  ActionIcon,
  Popover,
  ScrollArea,
  SegmentedControl,
  Select,
  Stack,
  Text,
  Title,
  Tooltip,
} from '@mantine/core'
import {
  HAND_STYLES,
  MULTIPLEX_STYLES,
  type HandStyle,
  type MultiplexStyle,
  type ThrowStyle,
} from '@gojuggle/animator-core'
import { BeatStylesIcon } from '../icons'
import type { BeatThrow } from '../lib/beatThrows'

const HAND_LABELS: Record<HandStyle, string> = {
  normal: 'Normal',
  claw: 'Claw',
  penguin: 'Penguin',
}
const MULTIPLEX_LABELS: Record<MultiplexStyle, string> = {
  stacked: 'Stacked',
  side: 'Side by side',
}
const handData = HAND_STYLES.map((v) => ({ value: v, label: HAND_LABELS[v] }))
const multiplexData = MULTIPLEX_STYLES.map((v) => ({ value: v, label: MULTIPLEX_LABELS[v] }))

/**
 * The style of a pattern's throws: how a hand throws and catches (normal, claw,
 * penguin) and how a multiplex's props sit in it, for every throw and for
 * each throw on its own. A throw set to what all of them are is not an
 * exception, so changing the default moves it with the rest.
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
  const setThrow = (key: string, patch: Partial<ThrowStyle>) => {
    const next = { ...throwStyles[key], ...patch }
    for (const k of Object.keys(next) as (keyof ThrowStyle)[]) {
      if (next[k] === style[k]) delete next[k]
    }
    const rest = Object.fromEntries(Object.entries(throwStyles).filter(([k]) => k !== key))
    onThrowStylesChange(Object.keys(next).length > 0 ? { ...rest, [key]: next } : rest)
  }
  return (
    <Popover width={300} position="bottom-end">
      <Tooltip label="Throw and catch styles">
        <Popover.Target>
          <ActionIcon size="lg" variant="default" aria-label="Throw and catch styles">
            <BeatStylesIcon size={18} />
          </ActionIcon>
        </Popover.Target>
      </Tooltip>
      <Popover.Dropdown mah="calc(100dvh - 140px)" style={{ overflowY: 'auto' }}>
        <Stack gap={8}>
          <Title order={5}>Every throw</Title>
          <Select
            size="xs"
            label="Throw"
            value={style.throw}
            onChange={(v) => v && onStyleChange({ ...style, throw: v as HandStyle })}
            allowDeselect={false}
            data={handData}
          />
          <Select
            size="xs"
            label="Catch"
            value={style.catch}
            onChange={(v) => v && onStyleChange({ ...style, catch: v as HandStyle })}
            allowDeselect={false}
            data={handData}
          />
          {anyMultiplex ? (
            <SegmentedControl
              size="xs"
              fullWidth
              aria-label="Multiplex layout"
              value={style.multiplex}
              onChange={(v) => onStyleChange({ ...style, multiplex: v as MultiplexStyle })}
              data={multiplexData}
            />
          ) : null}
          <Title order={5}>Each throw</Title>
          {throws.length === 0 ? (
            <Text size="xs" c="dimmed">
              No throws to style.
            </Text>
          ) : (
            <ScrollArea.Autosize mah={320} type="auto">
              <Stack gap={10} pr={8}>
                {throws.map((t) => {
                  const own = throwStyles[t.key]
                  return (
                    <Stack key={t.key} gap={4}>
                      <Text size="xs" fw={600}>
                        {t.label}
                      </Text>
                      <Select
                        size="xs"
                        aria-label={`${t.label}: throw`}
                        value={own?.throw ?? style.throw}
                        onChange={(v) => v && setThrow(t.key, { throw: v as HandStyle })}
                        allowDeselect={false}
                        data={handData}
                        leftSection={<Text size="xs">Throw</Text>}
                        leftSectionWidth={52}
                      />
                      <Select
                        size="xs"
                        aria-label={`${t.label}: catch`}
                        value={own?.catch ?? style.catch}
                        onChange={(v) => v && setThrow(t.key, { catch: v as HandStyle })}
                        allowDeselect={false}
                        data={handData}
                        leftSection={<Text size="xs">Catch</Text>}
                        leftSectionWidth={52}
                      />
                      {t.multiplex ? (
                        <Select
                          size="xs"
                          aria-label={`${t.label}: multiplex layout`}
                          value={own?.multiplex ?? style.multiplex}
                          onChange={(v) => v && setThrow(t.key, { multiplex: v as MultiplexStyle })}
                          allowDeselect={false}
                          data={multiplexData}
                        />
                      ) : null}
                    </Stack>
                  )
                })}
              </Stack>
            </ScrollArea.Autosize>
          )}
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}
