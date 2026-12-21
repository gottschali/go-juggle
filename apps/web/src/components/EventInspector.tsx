import type { Rule, Sim } from '@gojuggle/animator-core'
import {
  ActionIcon,
  Button,
  Group,
  Paper,
  Select,
  Stack,
  Table,
  Text,
  Textarea,
  Tooltip,
} from '@mantine/core'
import { dangerColor } from '../colors'
import { useCallback, useState } from 'react'
import { AddIcon, DeleteIcon } from '../icons'
import type { InspectedEvent } from '../lib/eventInspect'
import { LIBRARY_TILES } from '../lib/libraryTiles'
import { MoveGrid } from './MoveGrid'

const HANDS = ['Right hand', 'Left hand']

/**
 * One event of the animation, picked on the EventTimeline: what it throws
 * and catches, each value the animation gives it (where it catches and
 * throws, the points between, the hand's poses) and what set each one (a
 * rule of the trick's own, the preset, a modifier, the engine's default),
 * the engine's defaults that changed it (a hand-off), each with a rule to
 * leave it out, and a move to add right here, picked from a grid of the
 * library's moves (MoveGrid), each drawn as it would change this trick: for this event only, for this hand's
 * every such throw, or for every such throw. The rule it adds goes to the
 * trick's rules (ChoreoRulesPanel), where it can be changed or removed.
 */
export function EventInspector({
  event,
  onAddRule,
  remarks,
  onAddRemark,
  onRemoveRemark,
  previewOf,
  tempo,
}: {
  event: InspectedEvent
  onAddRule: (rule: Rule) => void
  /** The review's remarks on this event; leave out, with the callbacks, to offer none. */
  remarks?: string[]
  onAddRemark?: (text: string) => void
  onRemoveRemark?: (index: number) => void
  /** The animation with a rule added, or as it is for null, for the grid's pictures; leave out for none. */
  previewOf?: (rule: Rule | null) => Sim | null
  /** Beats per second the previews are built for. */
  tempo?: number
}) {
  const [move, setMove] = useState('crossunder')
  const [remark, setRemark] = useState('')
  const [scope, setScope] = useState<string>('event')
  const chosen = event.scopes.find((s) => s.value === scope) ?? event.scopes[0]
  // by its content, not its identity: the event is a new object each render
  const selectKey = JSON.stringify(chosen.select)
  const preview = useCallback(
    (id: string | null) =>
      previewOf?.(
        id === null ? null : { select: JSON.parse(selectKey) as Rule['select'], mods: [{ id }] },
      ) ?? null,
    [previewOf, selectKey],
  )
  const moveLabel = LIBRARY_TILES.find((t) => t.id === move)?.label ?? move

  return (
    <Paper p="sm">
      <Stack gap="xs">
        <Group gap="xs">
          <Text fw={600}>
            {HANDS[event.hand]}, beat {event.beat}
          </Text>
          <Text size="sm" c="dimmed">
            throws {event.makes}
          </Text>
          <Text size="sm" c="dimmed">
            catches {event.catches}
          </Text>
        </Group>
        <Table withRowBorders={false} verticalSpacing={2} fz="sm">
          <Table.Tbody>
            {event.values.map((v) => (
              <Table.Tr key={v.label}>
                <Table.Td>{v.label}</Table.Td>
                <Table.Td>{v.value}</Table.Td>
                <Table.Td c={v.own ? undefined : 'dimmed'} fw={v.own ? 600 : undefined}>
                  {v.from}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        {event.defaults.map((d) => (
          <Group key={d.id} gap="xs" wrap="nowrap">
            <Tooltip label={d.note} multiline w={260}>
              <Text size="xs" c="dimmed">
                Engine default: {d.label}
              </Text>
            </Tooltip>
            <Button size="compact-xs" variant="subtle" onClick={() => onAddRule(d.off)}>
              Leave it out here
            </Button>
          </Group>
        ))}
        <Text size="sm" fw={500}>
          Add a move
        </Text>
        <MoveGrid
          value={move}
          onChange={setMove}
          preview={previewOf ? preview : undefined}
          tempo={tempo}
        />
        <Group gap="xs" align="flex-end" wrap="wrap">
          <Select
            label="To"
            size="xs"
            w={240}
            data={event.scopes.map(({ value, label }) => ({ value, label }))}
            value={chosen.value}
            allowDeselect={false}
            onChange={(v) => v && setScope(v)}
          />
          <Button
            size="xs"
            leftSection={<AddIcon size={14} />}
            onClick={() => onAddRule({ select: chosen.select, mods: [{ id: move }] })}
          >
            Add {moveLabel}
          </Button>
        </Group>
        {remarks && onAddRemark ? (
          <Stack gap={4}>
            {remarks.map((r, i) => (
              <Group key={`${i} ${r}`} gap="xs" wrap="nowrap" align="flex-start">
                <Text size="sm" style={{ flex: 1, whiteSpace: 'pre-wrap' }}>
                  {r}
                </Text>
                {onRemoveRemark ? (
                  <ActionIcon
                    color={dangerColor}
                    aria-label="Remove the remark"
                    onClick={() => onRemoveRemark(i)}
                  >
                    <DeleteIcon size={14} />
                  </ActionIcon>
                ) : null}
              </Group>
            ))}
            <Group gap="xs" align="flex-end" wrap="nowrap">
              <Textarea
                label="Remark on this event"
                size="xs"
                autosize
                minRows={1}
                style={{ flex: 1 }}
                placeholder="What is wrong here: the 2x stops dead"
                value={remark}
                onChange={(e) => setRemark(e.currentTarget.value)}
              />
              <Button
                size="xs"
                variant="default"
                disabled={!remark.trim()}
                onClick={() => {
                  onAddRemark(remark.trim())
                  setRemark('')
                }}
              >
                Add remark
              </Button>
            </Group>
          </Stack>
        ) : null}
      </Stack>
    </Paper>
  )
}
