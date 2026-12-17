import { ActionIcon, Button, Group, Menu, Stack, Tooltip } from '@mantine/core'
import { AddIcon, ShortenIcon } from '../../icons'
import { formatPassingInterface, type InterfaceBeat } from '../../lib/passingInterface'
import { fieldHintId, fieldLabelId } from '../../lib/fieldHint'
import { FieldLabel } from '../FieldLabel'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'

const FIELD_ID = 'passing-interface'

const BEATS: { beat: InterfaceBeat; label: string }[] = [
  {
    beat: 'p',
    get label() {
      return i18next.t('filters.passingInterface.pass')
    },
  },
  {
    beat: 's',
    get label() {
      return i18next.t('filters.passingInterface.self')
    },
  },
  {
    beat: '?',
    get label() {
      return i18next.t('filters.passingInterface.either')
    },
  },
]

const beatName = (beat: InterfaceBeat) => BEATS.find((b) => b.beat === beat)?.label ?? beat

/**
 * Picks a four-handed passing interface, a tile per beat of one juggler: a
 * pass (P), a self (S) or either (?). An interface needs an odd number of
 * beats, so the buttons beside the tiles add or take off two at a time, and
 * new beats start as either. Empty is no interface. Used by the generator's
 * filters, where the interface sets the period.
 */
export function PassingInterfaceInput({
  value,
  onChange,
  maxLength,
}: {
  /** The interface, `pss`, or '' for none. */
  value: string
  onChange: (value: string) => void
  /** The most beats it may have, an odd number. */
  maxLength: number
}) {
  const { t } = useTranslation()
  const beats = [...value] as InterfaceBeat[]
  const setBeat = (i: number, beat: InterfaceBeat) =>
    onChange(beats.map((b, j) => (j === i ? beat : b)).join(''))
  const grow = () => onChange(`${value}??`)
  const shrink = () => onChange(value.slice(0, Math.max(0, value.length - 2)))

  return (
    <Stack gap={6}>
      <FieldLabel
        fieldId={FIELD_ID}
        label={t('common.passingInterface')}
        hintLabel={t('filters.passingInterface.passingInterface')}
        hint={t('filters.passingInterface.twoJugglersThrowing')}
      />
      <Group
        id={FIELD_ID}
        role="group"
        aria-labelledby={fieldLabelId(FIELD_ID)}
        aria-describedby={fieldHintId(FIELD_ID)}
        gap="xs"
        wrap="wrap"
      >
        {beats.map((beat, i) => (
          <Menu key={i} position="bottom">
            <Menu.Target>
              <Button
                variant="default"
                w={44}
                h={44}
                p={0}
                ff="monospace"
                fz="lg"
                aria-label={t('filters.passingInterface.beatBeatName', {
                  i: i + 1,
                  beatName: beatName(beat),
                })}
              >
                {formatPassingInterface(beat)}
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              {BEATS.map((b) => (
                <Menu.Item
                  key={b.beat}
                  onClick={() => setBeat(i, b.beat)}
                  leftSection={
                    <span style={{ fontFamily: 'monospace' }}>
                      {formatPassingInterface(b.beat)}
                    </span>
                  }
                >
                  {b.label}
                </Menu.Item>
              ))}
            </Menu.Dropdown>
          </Menu>
        ))}
        {value === '' ? (
          <Button
            variant="light"
            leftSection={<AddIcon size={16} />}
            onClick={() => onChange('pss')}
          >
            {t('filters.passingInterface.setPassingInterface')}
          </Button>
        ) : (
          <Group gap={4}>
            <Tooltip label={t('filters.passingInterface.addTwoBeats')}>
              <ActionIcon
                variant="default"
                size="lg"
                aria-label={t('filters.passingInterface.addTwoBeats')}
                onClick={grow}
                disabled={value.length + 2 > maxLength}
              >
                <AddIcon size={16} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label={t('filters.passingInterface.removeTwoBeats', { count: value.length })}>
              <ActionIcon
                variant="default"
                size="lg"
                aria-label={t('filters.passingInterface.removeTwoBeats', { count: value.length })}
                onClick={shrink}
              >
                <ShortenIcon size={16} />
              </ActionIcon>
            </Tooltip>
          </Group>
        )}
      </Group>
    </Stack>
  )
}
