import { lowercaseFirst } from '../lib/translationText'
import { NumberInput } from '@mantine/core'
import { useState } from 'react'
import { Group, Text, UnstyledButton } from '@mantine/core'
import { accentColor } from '../colors'
import { ballColors, themeVar } from '../colors'
import { useTranslation } from 'react-i18next'

// Phosphor "Sphere" fill icon - inline SVG (viewBox 0 0 256 256)
function SphereIcon({
  size = 28,
  color = 'var(--mantine-color-text)',
}: {
  size?: number
  color?: string
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      fill={color}
      viewBox="0 0 256 256"
    >
      <path d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm88,104c0,6-17,16.23-48.77,21.17.51-7,.77-14.08.77-21.17,0-32.24-5.35-64.72-15.74-84.6A88.17,88.17,0,0,1,216,128ZM128,40c8.15,0,24,31.06,24,88,0,8.24-.34,15.92-.93,23.07-7.15.59-14.83.93-23.07.93-56.94,0-88-15.85-88-24A88.1,88.1,0,0,1,128,40ZM43.4,152.26C63.28,162.65,95.76,168,128,168c7.09,0,14.19-.26,21.17-.77C144.23,199,134,216,128,216A88.17,88.17,0,0,1,43.4,152.26ZM152.26,212.6c6.29-12,10.73-28.67,13.26-47.08,18.41-2.53,35-7,47.08-13.26A88.4,88.4,0,0,1,152.26,212.6Z" />
    </svg>
  )
}

type PickerMode = {
  mode?: 'picker'
  value: number
  onChange: (n: number) => void
  ballSize?: number
}

type InputMode = {
  mode: 'input'
  value: number | string
  onChange: (n: number | string) => void
  label?: string
  min?: number
  w?: number | string
}

type PropsBallPickerProps = (PickerMode | InputMode) & { max?: number }

export function PropsBallPicker(props: PropsBallPickerProps) {
  const { t } = useTranslation()
  const { max = 9 } = props

  if (props.mode === 'input') {
    const { value, onChange, label = t('shared.props', 'Props'), min, w } = props
    return <NumberInput label={label} min={min} max={max} value={value} onChange={onChange} w={w} />
  }

  const { value, onChange, ballSize = 24 } = props
  return <PickerBody value={value} onChange={onChange} max={max} ballSize={ballSize} />
}

function PickerBody({
  value,
  onChange,
  max,
  ballSize,
}: {
  value: number
  onChange: (n: number) => void
  max: number
  ballSize: number
}) {
  const { t } = useTranslation()
  const [hover, setHover] = useState(0)
  const active = hover || value

  return (
    <div>
      <Text size="sm" fw={600} mb={7} lh={1.3}>
        {t('shared.props', 'Props')}
      </Text>
      <Group gap={12} align="center" wrap="nowrap">
        <Group
          gap={4}
          onMouseLeave={() => setHover(0)}
          style={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 2 }}
        >
          {Array.from({ length: max }, (_, i) => {
            const n = i + 1
            const filled = n <= active
            const isPreview = hover > 0 && n <= hover
            return (
              <UnstyledButton
                key={n}
                aria-label={
                  n > 1 ? t('ui.nProps', '{{n}} props', { n }) : t('ui.nProp', '{{n}} prop', { n })
                }
                title={
                  n > 1 ? t('ui.nProps', '{{n}} props', { n }) : t('ui.nProp', '{{n}} prop', { n })
                }
                onMouseEnter={() => setHover(n)}
                onClick={() => onChange(n)}
                style={{
                  padding: 3,
                  lineHeight: 0,
                  borderRadius: 6,
                  transition: 'transform 80ms ease',
                }}
                onMouseDown={(e) => (e.currentTarget.style.transform = 'translateY(-2px)')}
                onMouseUp={(e) => (e.currentTarget.style.transform = '')}
              >
                <SphereIcon
                  size={ballSize}
                  color={
                    filled
                      ? isPreview
                        ? themeVar(ballColors.preview)
                        : themeVar(ballColors.chosen)
                      : themeVar(ballColors.off)
                  }
                />
              </UnstyledButton>
            )
          })}
        </Group>
        <Text
          size="sm"
          c="dimmed"
          style={{ fontVariantNumeric: 'tabular-nums', userSelect: 'none', whiteSpace: 'nowrap' }}
        >
          <Text component="span" fw={700} size="md" c={accentColor}>
            {value}
          </Text>{' '}
          {lowercaseFirst(t('shared.prop', 'prop'))}
          {value !== 1 ? 's' : ''}
        </Text>
      </Group>
    </div>
  )
}
