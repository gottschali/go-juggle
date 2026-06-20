import { NumberInput } from '@mantine/core'
import { ExperimentalRibbon } from './ExperimentalRibbon'

interface MultiplexInputProps {
  value: number | string
  onChange: (value: number | string) => void
}

export function MultiplexInput({ value, onChange }: MultiplexInputProps) {
  return (
    <ExperimentalRibbon>
      <NumberInput
        label="Multiplex"
        description="Max balls thrown at once"
        min={1}
        max={10}
        value={value}
        onChange={onChange}
      />
    </ExperimentalRibbon>
  )
}
