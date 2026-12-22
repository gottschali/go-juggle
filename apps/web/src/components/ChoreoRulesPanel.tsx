import type { Sim, ModRef, Rule, Selector } from '@gojuggle/animator-core'
import { LIBRARY_TILES } from '../lib/libraryTiles'
import { MoveGrid } from './MoveGrid'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import {
  ActionIcon,
  Button,
  Group,
  NumberInput,
  Paper,
  Select,
  Stack,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { useCallback, useState } from 'react'
import { dangerColor, warningColor } from '../colors'
import { AddIcon, CodeIcon, DeleteIcon, DropdownIcon } from '../icons'

const handOptions = (t: TFunction) => [
  { value: 'any', label: t('animator.rules.eitherHand') },
  { value: '0', label: t('animator.rules.rightHand') },
  { value: '1', label: t('animator.rules.leftHand') },
]
const crossingOptions = (t: TFunction) => [
  { value: 'any', label: t('animator.rules.crossingOrNot') },
  { value: 'yes', label: t('animator.rules.crossing') },
  { value: 'no', label: t('animator.rules.sameHand') },
]

/** A rule the form shows field by field: one entry applied, with no ops or anchor of its own. */
const isMoveRule = (r: Rule): r is Rule & { mods: [ModRef] } =>
  r.mods?.length === 1 && !r.ops?.length && r.at === undefined && r.when === undefined

const multiplexOptions = (t: TFunction) => [
  { value: 'any', label: t('animator.rules.onePropOrSeveral') },
  { value: 'single', label: t('animator.rules.oneProp') },
  { value: 'multiplex', label: t('animator.rules.multiplex') },
]

const crossingOf = (v: boolean | undefined) => (v === undefined ? 'any' : v ? 'yes' : 'no')
const crossingFrom = (v: string | null) => (v === 'yes' ? true : v === 'no' ? false : undefined)

/** The selector with a field set, or left out where it is `undefined`. */
function withField<K extends keyof Selector>(s: Selector, key: K, value: Selector[K]): Selector {
  const next = { ...s }
  if (value === undefined) delete next[key]
  else next[key] = value
  return next
}

/** The fields the form doesn't show, in words, so they are not lost from sight. */
function otherFields(s: Selector, t: TFunction): string | null {
  const parts = [
    s.index !== undefined && t('animator.rules.alsoOnlyIndex', { index: s.index }),
    s.prop !== undefined && t('animator.rules.alsoOnlyProp', { prop: s.prop + 1 }),
    s.beat && t('animator.rules.alsoOnlyBeat', { i: s.beat.i, period: s.beat.period }),
  ].filter(Boolean)
  return parts.length ? t('animator.rules.alsoOnly', { fields: parts.join(', ') }) : null
}

/** A throw as siteswap writes it: a height (a letter from 10), then x where it crosses, T where a 2 is tossed. */
type ThrowText = { height?: number; crossing?: boolean; tossed?: boolean }

const throwText = ({ height, crossing, tossed }: ThrowText) =>
  height === undefined
    ? ''
    : `${height < 10 ? height : String.fromCharCode(87 + height)}${crossing ? 'x' : ''}${tossed ? 'T' : ''}`

/** The throw written in `text`, or null where it is none; empty is any throw. */
function parseThrow(text: string): ThrowText | null {
  const t = text.trim()
  if (t === '') return { height: undefined, crossing: undefined, tossed: undefined }
  const m = /^([0-9]|[a-z])(x)?(t)?$/i.exec(t)
  if (!m) return null
  const h = /[0-9]/.test(m[1]) ? Number(m[1]) : m[1].toLowerCase().charCodeAt(0) - 87
  // no x leaves the crossing open: an odd throw of an async pattern crosses without one
  return { height: h, crossing: m[2] ? true : undefined, tossed: m[3] ? true : undefined }
}

/**
 * A throw in siteswap notation (4, 4x, 2T): the height, whether it crosses
 * and whether a 2 is tossed. Without an x either way; the crossing select
 * beside it can say "to the same hand".
 */
function ThrowInput({
  label,
  value,
  onChange,
}: {
  label: string
  value: ThrowText
  onChange: (t: ThrowText) => void
}) {
  const { t: translate } = useTranslation()
  const [text, setText] = useState(() => throwText(value))
  const [error, setError] = useState(false)
  return (
    <TextInput
      label={label}
      placeholder={translate('animator.rules.any')}
      size="xs"
      w={90}
      value={text}
      error={error ? translate('animator.rules.throwFormat') : undefined}
      onChange={(e) => {
        const next = e.currentTarget.value
        setText(next)
        const t = parseThrow(next)
        setError(t === null)
        if (t)
          onChange({
            ...t,
            // keep "to the same hand" from the select where no x is written
            crossing: t.crossing ?? (value.crossing === false ? false : undefined),
          })
      }}
    />
  )
}

function MoveRule({
  onPick,
  rule,
  onChange,
}: {
  onPick: () => void
  rule: Rule & { mods: [ModRef] }
  onChange: (r: Rule) => void
}) {
  const { t } = useTranslation()
  const ref = rule.mods[0]
  const entry = LIBRARY_TILES.find((e) => e.id === ref.id)
  const sel = rule.select
  const setSel = (s: Selector) => onChange({ ...rule, select: s })
  const setParam = (key: string, value: string | number | undefined) => {
    const params = { ...ref.params }
    if (value === undefined) delete params[key]
    else params[key] = value
    onChange({
      ...rule,
      mods: [{ ...ref, ...(Object.keys(params).length ? { params } : { params: undefined }) }],
    })
  }
  const height = (v: number | string) => (typeof v === 'number' && v >= 0 ? v : undefined)
  const caught = sel.caught ?? {}
  // a beat of the ladder's count: the fields keep what is typed until both are set
  const [beat, setBeat] = useState<{ i?: number; cycle?: number }>(() => ({ ...sel.event }))
  const setEvent = (i: number | undefined, cycle: number | undefined) => {
    setBeat({ i, cycle })
    setSel(
      withField(
        sel,
        'event',
        i !== undefined && cycle !== undefined && cycle >= 1 ? { cycle, i: i % cycle } : undefined,
      ),
    )
  }
  const setCaught = (c: Selector['caught']) =>
    setSel(withField(sel, 'caught', c && Object.keys(c).length ? c : undefined))

  return (
    <Stack gap={6}>
      <Group gap="xs" align="flex-end" wrap="wrap">
        <Tooltip label={entry?.note} multiline w={260} disabled={!entry?.note}>
          <Button
            size="xs"
            variant="default"
            leftSection={entry && <entry.Icon size={16} />}
            rightSection={<DropdownIcon size={14} />}
            onClick={onPick}
          >
            {entry?.label ?? ref.id}
          </Button>
        </Tooltip>
        {Object.entries(entry?.params ?? {}).map(([key, p]) =>
          p.kind === 'choice' ? (
            <Select
              key={key}
              label={key}
              size="xs"
              w={120}
              data={p.options}
              value={String(ref.params?.[key] ?? p.default)}
              allowDeselect={false}
              onChange={(v) => setParam(key, v === p.default ? undefined : (v ?? undefined))}
            />
          ) : (
            <NumberInput
              key={key}
              label={key}
              size="xs"
              w={90}
              min={p.min}
              max={p.max}
              value={Number(ref.params?.[key] ?? p.default)}
              onChange={(v) =>
                setParam(key, typeof v === 'number' && v !== p.default ? v : undefined)
              }
            />
          ),
        )}
      </Group>
      <Group gap="xs" align="flex-end" wrap="wrap">
        <Select
          label={t('animator.rules.on')}
          size="xs"
          w={130}
          data={handOptions(t)}
          value={sel.hand === undefined ? 'any' : String(sel.hand)}
          allowDeselect={false}
          onChange={(v) =>
            setSel(withField(sel, 'hand', v === '0' ? 0 : v === '1' ? 1 : undefined))
          }
        />
        <ThrowInput
          label={t('animator.rules.throwingA')}
          value={sel}
          onChange={(t) =>
            setSel(
              withField(
                withField(withField(sel, 'height', t.height), 'crossing', t.crossing),
                'tossed',
                t.tossed,
              ),
            )
          }
        />
        <Select
          aria-label={t('animator.rules.makesCrossing')}
          size="xs"
          w={150}
          data={crossingOptions(t)}
          value={crossingOf(sel.crossing)}
          allowDeselect={false}
          onChange={(v) => setSel(withField(sel, 'crossing', crossingFrom(v)))}
        />
        <ThrowInput
          label={t('animator.rules.catchingA')}
          value={caught}
          onChange={(t) => setCaught({ ...caught, ...t })}
        />
        <Select
          aria-label={t('animator.rules.caughtCrossed')}
          size="xs"
          w={150}
          data={crossingOptions(t)}
          value={crossingOf(caught.crossing)}
          allowDeselect={false}
          onChange={(v) => setCaught({ ...caught, crossing: crossingFrom(v) })}
        />
        <Select
          label={t('animator.rules.throwing')}
          size="xs"
          w={150}
          data={multiplexOptions(t)}
          value={sel.multiplex === undefined ? 'any' : sel.multiplex ? 'multiplex' : 'single'}
          allowDeselect={false}
          onChange={(v) =>
            setSel(
              withField(
                sel,
                'multiplex',
                v === 'multiplex' ? true : v === 'single' ? false : undefined,
              ),
            )
          }
        />
        <NumberInput
          label={t('animator.rules.onBeat')}
          placeholder={t('animator.rules.any')}
          size="xs"
          w={80}
          min={0}
          value={beat.i ?? ''}
          onChange={(v) => setEvent(height(v), beat.cycle)}
        />
        <NumberInput
          label={t('animator.rules.ofEvery')}
          placeholder={t('animator.rules.beats')}
          size="xs"
          w={80}
          min={1}
          value={beat.cycle ?? ''}
          onChange={(v) => setEvent(beat.i, height(v))}
        />
      </Group>
      <Text size="xs" c="dimmed">
        {t('animator.rules.beatsNote')}
      </Text>
      {otherFields(sel, t) ? (
        <Text size="xs" c="dimmed">
          {otherFields(sel, t)}
        </Text>
      ) : null}
    </Stack>
  )
}

/** A rule as JSON, for what the form can't show: ops of its own, an anchor, several entries. */
function JsonRule({ rule, onChange }: { rule: Rule; onChange: (r: Rule) => void }) {
  const { t } = useTranslation()
  const [text, setText] = useState(() => JSON.stringify(rule))
  const [error, setError] = useState<string | null>(null)
  const commit = () => {
    try {
      const parsed = JSON.parse(text) as Rule
      if (!parsed || typeof parsed !== 'object' || typeof parsed.select !== 'object')
        throw new Error(t('animator.rules.needsSelect'))
      setError(null)
      onChange(parsed)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }
  return (
    <Textarea
      aria-label={t('animator.rules.ruleAsJson')}
      size="xs"
      autosize
      minRows={1}
      styles={{ input: { fontFamily: 'var(--mantine-font-family-monospace)' } }}
      value={text}
      onChange={(e) => setText(e.currentTarget.value)}
      onBlur={commit}
      error={error}
    />
  )
}

/**
 * A trick's moves on chosen throws: each applies a library move or modifier
 * (crossunder, slam, circle round a prop, ...) to the throws its selector
 * picks, such as every crossing 4 or every caught 2x, after the trick's
 * movement and modifiers. A rule with ops of its own shows as JSON. For the
 * movement itself (where the hands catch and throw), use ChoreoEditorPanel.
 */
export function ChoreoRulesPanel({
  rules,
  onChange,
  onHover,
  touches,
  focused = null,
  preview,
  tempo,
}: {
  preview?: (rules: Rule[]) => Sim | null
  tempo?: number
  rules: Rule[]
  onChange: (rules: Rule[]) => void
  /** The rule under the pointer or focus (its index), and null when it leaves: to light what it touches. */
  onHover?: (rule: number | null) => void
  /** How many events the hovered rule touches, to say so when it touches none. */
  touches?: { rule: number; count: number } | null
  /** A rule opened from elsewhere (its index), such as from the timeline: scrolled to and outlined. */
  focused?: number | null
}) {
  const { t } = useTranslation()
  const [picking, setPicking] = useState<number | null>(() => (preview && !rules.length ? 0 : null))
  // the rules with the picked entry in the rule being picked for, or without that rule for null
  const candidate = useCallback(
    (id: string | null) => {
      const index = picking ?? rules.length
      if (id === null) return rules.filter((_, j) => j !== index)
      const next = [...rules]
      const current = rules[index]
      if (current?.mods?.[0]?.id !== id)
        next[index] = current ? { ...current, mods: [{ id }] } : { select: {}, mods: [{ id }] }
      return next
    },
    [rules, picking],
  )
  const previewTile = useCallback(
    (id: string | null) => preview?.(candidate(id)) ?? null,
    [preview, candidate],
  )
  // which rules show as JSON, by index: those the form can't show, and any the user switched
  const [asJson, setAsJson] = useState<Set<number>>(() => new Set())
  const set = (i: number, r: Rule) => onChange(rules.map((x, j) => (j === i ? r : x)))
  const remove = (i: number) => {
    onChange(rules.filter((_, j) => j !== i))
    setAsJson(new Set([...asJson].filter((j) => j !== i).map((j) => (j > i ? j - 1 : j))))
  }
  const toggleJson = (i: number) => {
    const next = new Set(asJson)
    if (next.has(i)) next.delete(i)
    else next.add(i)
    setAsJson(next)
  }

  if (picking !== null)
    return (
      <Stack gap="xs">
        <MoveGrid
          value={rules[picking]?.mods?.[0]?.id ?? ''}
          preview={preview && previewTile}
          tempo={tempo}
          onChange={(id) => {
            onChange(candidate(id))
            setPicking(null)
          }}
        />
        <Button variant="subtle" size="xs" onClick={() => setPicking(null)}>
          {t('common.cancel')}
        </Button>
      </Stack>
    )

  return (
    <Stack gap="xs">
      {rules.length === 0 ? (
        <Text size="xs" c="dimmed">
          {t('animator.rules.noMoves')}
        </Text>
      ) : null}
      {rules.map((rule, i) => {
        const form = isMoveRule(rule) && !asJson.has(i)
        return (
          // rules have no ids; the JSON of the rule keeps a row's text in step with it
          <Paper
            key={`${i} ${form ? '' : JSON.stringify(rule)}`}
            ref={
              i === focused
                ? (el: HTMLDivElement | null) => el?.scrollIntoView({ block: 'nearest' })
                : undefined
            }
            style={
              i === focused ? { borderColor: 'var(--mantine-primary-color-filled)' } : undefined
            }
            p="xs"
            onMouseEnter={() => onHover?.(i)}
            onMouseLeave={() => onHover?.(null)}
            onFocus={() => onHover?.(i)}
            onBlur={() => onHover?.(null)}
          >
            <Group gap="xs" align="flex-start" wrap="nowrap">
              <div style={{ flex: 1, minWidth: 0 }}>
                {form ? (
                  <MoveRule
                    onPick={() => {
                      onHover?.(null)
                      setPicking(i)
                    }}
                    rule={rule}
                    onChange={(r) => set(i, r)}
                  />
                ) : (
                  <JsonRule rule={rule} onChange={(r) => set(i, r)} />
                )}
              </div>
              {isMoveRule(rule) ? (
                <Tooltip
                  label={form ? t('animator.rules.editAsJson') : t('animator.rules.editInForm')}
                >
                  <ActionIcon
                    aria-label={
                      form ? t('animator.rules.editRuleAsJson') : t('animator.rules.editRuleInForm')
                    }
                    aria-pressed={!form}
                    onClick={() => toggleJson(i)}
                  >
                    <CodeIcon size={16} />
                  </ActionIcon>
                </Tooltip>
              ) : null}
              <ActionIcon
                color={dangerColor}
                aria-label={t('animator.rules.remove')}
                onClick={() => remove(i)}
              >
                <DeleteIcon size={16} />
              </ActionIcon>
            </Group>
            {touches?.rule === i && touches.count === 0 ? (
              <Text size="xs" c={warningColor} mt={4}>
                {t('animator.rules.touchesNothing')}
              </Text>
            ) : null}
          </Paper>
        )
      })}
      <Group gap="xs">
        <Button
          size="xs"
          variant="default"
          leftSection={<AddIcon size={14} />}
          onClick={() => setPicking(rules.length)}
        >
          {t('animator.rules.addMove')}
        </Button>
        <Button
          size="xs"
          variant="subtle"
          leftSection={<CodeIcon size={14} />}
          onClick={() => {
            setAsJson(new Set([...asJson, rules.length]))
            onChange([
              ...rules,
              { select: {}, at: 'throw', ops: [{ op: 'offset', v: [0, 0, 10] }] },
            ])
          }}
        >
          {t('animator.rules.addJson')}
        </Button>
      </Group>
    </Stack>
  )
}
