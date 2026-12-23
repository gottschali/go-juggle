import type { Meta, StoryObj } from '@storybook/react-vite'
import { useArgs } from 'storybook/preview-api'
import { expect, fn, waitFor } from 'storybook/test'
import { MetricValueInput } from './MetricValueInput'

const meta = {
  component: MetricValueInput,
  tags: ['ai-generated'],
  args: { metric: 'catches', value: '', onMetricChange: fn(), onValueChange: fn() },
  // Controlled, like everywhere it's used: the value and metric follow the input.
  render: function Render(args) {
    const [, updateArgs] = useArgs<typeof args>()
    return (
      <MetricValueInput
        {...args}
        onValueChange={(value) => {
          args.onValueChange(value)
          updateArgs({ value })
        }}
        onMetricChange={(metric) => {
          args.onMetricChange(metric)
          updateArgs({ metric })
        }}
      />
    )
  },
} satisfies Meta<typeof MetricValueInput>

export default meta
type Story = StoryObj<typeof meta>

/**
 * Catches of a pattern can be typed as rounds of it: "12r" of 531 is 36
 * catches. The pattern's catches per round come from the siteswap module.
 */
export const CatchesInRounds: Story = {
  args: { siteswap: '531' },
  play: async ({ canvas, userEvent, args }) => {
    const input = canvas.getByRole('textbox', { name: 'Catches' })
    // Once the siteswap module has loaded and read the pattern: compiling it takes a few seconds.
    await waitFor(() => expect(input).toHaveAttribute('placeholder', 'Catches or 5r'), {
      timeout: 15_000,
    })
    // One change, as from the r button: each key would re-render the story with new args.
    await userEvent.click(input)
    await userEvent.paste('12r')
    await expect(args.onValueChange).toHaveBeenLastCalledWith(36)
  },
}

/**
 * A timed run typed as catches: "90s" switches the field to a duration of
 * 1m 30s, so the run is logged as the time it was.
 */
export const TimeTypedAsCatches: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('textbox', { name: 'Catches' }))
    await userEvent.paste('90s')
    await expect(args.onMetricChange).toHaveBeenLastCalledWith('duration')
    await expect(args.onValueChange).toHaveBeenLastCalledWith(90)
  },
}

/** A trick without a pattern: catches as a plain number. */
export const Catches: Story = {
  args: { value: 42 },
  play: async ({ canvas }) => {
    // The stopwatch is there on catches too; a time it takes switches to duration.
    await expect(canvas.getByRole('button', { name: 'Timer' })).toBeVisible()
  },
}

/** A duration trick: the same box holds the duration fields and the timer. */
export const Duration: Story = { args: { metric: 'duration', value: 95 } }

/** Counting attempts (a goal of 10 tries), whatever each attempt was measured in. */
export const AsCount: Story = { args: { value: 10, asCount: true } }
