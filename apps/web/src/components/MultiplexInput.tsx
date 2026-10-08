import { NumberInput } from '@mantine/core'
import { ExperimentalRibbon } from './ExperimentalRibbon'

interface MultiplexInputProps {
  value: number | string
  onChange: (value: number | string) => void
  max?: number
}

export function MultiplexInput({ value, onChange, max = 10 }: MultiplexInputProps) {
  return (
    <ExperimentalRibbon>
      <NumberInput
        label="Multiplex"
        description="Max balls thrown at once"
        min={1}
        max={max}
        value={value}
        onChange={onChange}
      />
    </ExperimentalRibbon>
  )
}
