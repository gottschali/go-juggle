import { Group, NumberInput } from '@mantine/core'
import { PropsBallPicker } from './PropsBallPicker'

interface PropsHeightInputsProps {
  propsValue: number | string
  heightValue: number | string
  onPropsChange: (value: number | string) => void
  onHeightChange: (value: number | string) => void
}

export function PropsHeightInputs({
  propsValue,
  heightValue,
  onPropsChange,
  onHeightChange,
}: PropsHeightInputsProps) {
  return (
    <Group grow>
      <PropsBallPicker mode="input" min={1} max={20} value={propsValue} onChange={onPropsChange} />
      <NumberInput
        label="Max height"
        min={0}
        max={20}
        value={heightValue}
        onChange={onHeightChange}
      />
    </Group>
  )
}
