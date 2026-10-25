import { NumberInput } from '@mantine/core'
import { ExperimentalRibbon } from './ExperimentalRibbon'
import { Term } from './Term'

interface MultiplexInputProps {
  value: number | string
  onChange: (value: number | string) => void
  max?: number
}

export function MultiplexInput({ value, onChange, max = 10 }: MultiplexInputProps) {
  return (
    <ExperimentalRibbon>
      <NumberInput
        label={
          // A form label: the click is the input's, so the word only explains itself.
          <Term id="multiplex" link={false}>
            Multiplex
          </Term>
        }
        description="Max balls thrown at once"
        min={1}
        max={max}
        value={value}
        onChange={onChange}
      />
    </ExperimentalRibbon>
  )
}
