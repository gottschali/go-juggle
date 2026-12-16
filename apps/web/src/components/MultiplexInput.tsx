import { NumberInput } from '@mantine/core'
import { ExperimentalRibbon } from './ExperimentalRibbon'
import { Term } from './Term'
import { useTranslation } from 'react-i18next'

interface MultiplexInputProps {
  value: number | string
  onChange: (value: number | string) => void
  max?: number
}

export function MultiplexInput({ value, onChange, max = 10 }: MultiplexInputProps) {
  const { t } = useTranslation()
  return (
    <ExperimentalRibbon>
      <NumberInput
        label={
          // A form label: the click is the input's, so the word only explains itself.
          <Term id="multiplex" link={false}>
            {t('shared.multiplex', 'Multiplex')}
          </Term>
        }
        description={t('ui.maxBallsThrownAtOnce', 'Max balls thrown at once')}
        min={1}
        max={max}
        value={value}
        onChange={onChange}
      />
    </ExperimentalRibbon>
  )
}
