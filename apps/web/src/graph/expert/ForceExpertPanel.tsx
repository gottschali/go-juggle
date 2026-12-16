import { SegmentedControl, Slider, Stack, Text } from '@mantine/core'
import { FORCE_PRESETS } from './presets'
import type { ForceConfig } from './ForceConfig'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'

export interface ForceExpertPanelProps {
  value: ForceConfig
  onChange: (next: ForceConfig) => void
}

interface SliderField {
  key: keyof ForceConfig
  label: string
  min: number
  max: number
  step: number
}

const SLIDER_FIELDS: SliderField[] = [
  {
    key: 'linkDistance',
    get label() {
      return i18next.t('stateGraph.linkDistance', 'Link distance')
    },
    min: 40,
    max: 240,
    step: 5,
  },
  {
    key: 'linkStrength',
    get label() {
      return i18next.t('stateGraph.linkStrength', 'Link strength')
    },
    min: 0,
    max: 2,
    step: 0.05,
  },
  {
    key: 'chargeStrength',
    get label() {
      return i18next.t('stateGraph.charge', 'Charge')
    },
    min: -1500,
    max: -100,
    step: 25,
  },
  {
    key: 'collisionRadius',
    get label() {
      return i18next.t('stateGraph.collisionRadius', 'Collision radius')
    },
    min: 20,
    max: 100,
    step: 5,
  },
  {
    key: 'centerStrength',
    get label() {
      return i18next.t('stateGraph.centerPull', 'Center pull')
    },
    min: 0,
    max: 0.2,
    step: 0.005,
  },
  {
    key: 'alphaDecay',
    get label() {
      return i18next.t('stateGraph.coolingRate', 'Cooling rate')
    },
    min: 0.005,
    max: 0.1,
    step: 0.001,
  },
  {
    key: 'velocityDecay',
    get label() {
      return i18next.t('stateGraph.friction', 'Friction')
    },
    min: 0.1,
    max: 0.9,
    step: 0.01,
  },
]

export function ForceExpertPanel({ value, onChange }: ForceExpertPanelProps) {
  const { t } = useTranslation()
  const activePreset = FORCE_PRESETS.find((p) =>
    SLIDER_FIELDS.every((f) => Math.abs(p.config[f.key] - value[f.key]) < 1e-9),
  )

  return (
    <Stack gap={6}>
      <Text size="xs" fw={600}>
        {t('stateGraph.forcePhysics', 'Force physics')}
      </Text>
      <SegmentedControl
        size="xs"
        value={activePreset?.id ?? ''}
        onChange={(id) => {
          const preset = FORCE_PRESETS.find((p) => p.id === id)
          if (preset) onChange(preset.config)
        }}
        data={FORCE_PRESETS.map((p) => ({ label: p.label, value: p.id }))}
      />
      {SLIDER_FIELDS.map((field) => (
        <Stack key={field.key} gap={2}>
          <Text size="xs" c="dimmed">
            {field.label}: {value[field.key].toFixed(field.step < 1 ? 3 : 0)}
          </Text>
          <Slider
            size="xs"
            min={field.min}
            max={field.max}
            step={field.step}
            value={value[field.key]}
            onChange={(v) => onChange({ ...value, [field.key]: v })}
            label={null}
          />
        </Stack>
      ))}
    </Stack>
  )
}
