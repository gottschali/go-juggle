import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { expect, fn, spyOn, within } from 'storybook/test'
import { media } from '../breakpoints'
import { SiteswapPatternInput } from './SiteswapPatternInput'

const meta = {
  component: SiteswapPatternInput,
  tags: ['ai-generated'],
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    return <SiteswapPatternInput {...args} value={value} onChange={setValue} />
  },
} satisfies Meta<typeof SiteswapPatternInput>

export default meta
type Story = StoryObj<typeof meta>

/** An input on its own, anywhere a pattern is typed: it only says whether the pattern is valid. */
export const Default: Story = {
  args: { value: '531', onChange: () => {} },
}

/** In an app that takes a pattern: a sync pattern the game cannot play gets a warning and the notation it takes. */
export const UnsupportedNotation: Story = {
  name: 'Sync pattern in the Siteswap Game',
  args: {
    label: 'Pattern for the Siteswap Game',
    value: '(4,2x)*',
    onChange: () => {},
    appId: 'game',
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body)
    await userEvent.click(canvas.getByLabelText('Pattern for the Siteswap Game'))
    await expect(
      await page.findByText("Written in sync notation, which this field doesn't take"),
    ).toBeVisible()
    await expect(page.getByText('Supported notation')).toBeVisible()
  },
}

/**
 * When typing sync or passing notation, move past an inserted character with
 * Tab or its key. A typed fraction is written with the fraction slash.
 */
export const NotationShortcuts: Story = {
  args: { value: '', onChange: () => {} },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const input = canvas.getByLabelText('Siteswap pattern')
    await userEvent.click(input)
    await userEvent.keyboard('([[44],2x)')
    await expect(input).toHaveValue('([44],2x)')
    await userEvent.clear(input)
    await userEvent.keyboard('({Backspace}')
    await expect(input).toHaveValue('')
    await userEvent.clear(input)
    await userEvent.keyboard('<3p{Tab}3p>')
    await expect(input).toHaveValue('<3p|3p>')
    await userEvent.clear(input)
    await userEvent.paste('({4,4,4},{6,6})')
    await expect(input).toHaveValue('({4,4,4},{6,6})')
    await userEvent.clear(input)
    await userEvent.paste('4.5p 3 3')
    await expect(
      await canvas.findByLabelText('Valid siteswap, in passing and Prechac notation'),
    ).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Open siteswap keypad' }))
    const page = within(canvasElement.ownerDocument.body)
    const toggle = await page.findByRole('switch', { name: 'Autocomplete' })
    await userEvent.click(toggle)
    await expect(toggle).not.toBeChecked()
    await userEvent.clear(input)
    await userEvent.keyboard('(')
    await expect(input).toHaveValue('(')
    await userEvent.click(toggle)
    await userEvent.click(page.getByRole('button', { name: 'Done' }))
    await userEvent.clear(input)
    const longPattern = '5'.repeat(260)
    await userEvent.paste(longPattern)
    await userEvent.keyboard('(')
    await expect(input).toHaveValue(longPattern + '(')
    await userEvent.clear(input)
    await userEvent.keyboard('(4{Tab}2x')
    await expect(input).toHaveValue('(4,2x)')
    await userEvent.clear(input)
    await userEvent.keyboard('{{2/3')
    await expect(input).toHaveValue('{²⁄₃}')
    await userEvent.keyboard('{Backspace}')
    await expect(input).toHaveValue('{2/}')
  },
}

/**
 * While a pattern is unfinished, the best ending shows inline, Tab or Right
 * taking it, and the others in a list below.
 */
export const PatternSuggestions: Story = {
  args: { value: '52', onChange: () => {} },
  play: async ({ canvas, userEvent }) => {
    const input = canvas.getByLabelText('Siteswap pattern')
    await userEvent.click(input)
    await userEvent.keyboard('{End}')
    await expect(await canvas.findByRole('option', { name: '525' })).toBeVisible()
    await expect(canvas.getByText('2', { exact: true })).toBeVisible()
    await expect(canvas.getByText('Tab')).toBeVisible()
    await userEvent.keyboard('{Tab}')
    await expect(input).toHaveValue('522')
  },
}

/**
 * Once what was typed is a pattern, suggestions to go on wait until Down asks
 * for them. Enter takes the one chosen.
 */
export const GoingOnFromAPattern: Story = {
  args: { value: '531', onChange: () => {}, inputProps: { onKeyDown: fn() } },
  play: async ({ args, canvas, userEvent }) => {
    const input = canvas.getByLabelText('Siteswap pattern')
    await userEvent.click(input)
    await userEvent.keyboard('{End}')
    const [option] = await canvas.findAllByRole('option', { name: /^531./, hidden: true })
    await expect(option).not.toBeVisible()
    await userEvent.keyboard('{ArrowDown}')
    await expect(option).toBeVisible()
    // Enter takes the chosen suggestion, and is not the field's own Enter (submit, import).
    const chosen = option.textContent
    await userEvent.keyboard('{Enter}')
    await expect(input).toHaveValue(chosen)
    await expect(args.inputProps?.onKeyDown).not.toHaveBeenCalledWith(
      expect.objectContaining({ key: 'Enter' }),
    )
  },
}

/** A field for three-prop patterns, multiplex allowed: suggestions keep to its props. */
export const ThreePropAsync: Story = {
  args: {
    label: 'Three-prop pattern',
    value: '53',
    onChange: () => {},
    constraints: { props: 3, supports: ['multiplex'] },
  },
  play: async ({ canvas, userEvent }) => {
    const input = canvas.getByLabelText('Three-prop pattern')
    await userEvent.clear(input)
    await userEvent.keyboard('(')
    await expect(input).toHaveValue('(')
    await userEvent.clear(input)
    await userEvent.keyboard('[[44]')
    await expect(input).toHaveValue('[44]')
    await userEvent.clear(input)
    await userEvent.keyboard('53')
    await canvas.findByRole('option', { name: '531', hidden: true })
    await userEvent.keyboard('{ArrowDown}')
    await expect(canvas.getByRole('option', { name: '531' })).toBeVisible()
    await expect(canvas.queryByRole('option', { name: '534' })).not.toBeInTheDocument()
  },
}

/** A field that needs period 3 keeps its suggestions to it, though longer patterns go on from 5. */
export const FixedPeriod: Story = {
  args: {
    label: 'Pattern with period 3',
    value: '5',
    onChange: () => {},
    constraints: { period: '3' },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText('Pattern with period 3'))
    await userEvent.keyboard('{End}')
    await canvas.findByRole('option', { name: '531', hidden: true })
    await userEvent.keyboard('{ArrowDown}')
    await expect(canvas.getByRole('option', { name: '531' })).toBeVisible()
    for (const option of canvas.getAllByRole('option')) {
      await expect(option.textContent).toHaveLength(3)
    }
  },
}

/** A valid pattern the field doesn't take, throws above its height: a warning in place of the check. */
export const OutsideConstraints: Story = {
  args: {
    label: 'Pattern up to height 5',
    value: '7',
    onChange: () => {},
    constraints: { height: '-5' },
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const icon = await canvas.findByLabelText('Throws as high as 7, here at most 5')
    await userEvent.hover(icon)
    await expect(
      await within(canvasElement.ownerDocument.body).findByText(
        'Throws as high as 7, here at most 5',
      ),
    ).toBeVisible()
  },
}

/** Sync and passing patterns complete too, the brackets the shortcuts closed included. */
export const SyncAndPassing: Story = {
  args: { value: '', onChange: () => {} },
  play: async ({ canvas, userEvent }) => {
    const input = canvas.getByLabelText('Siteswap pattern')
    await userEvent.click(input)
    await userEvent.keyboard('(4,')
    await expect(input).toHaveValue('(4,)')
    await canvas.findByRole('option', { name: '(4,2)', hidden: true })
    await userEvent.keyboard('{ArrowDown}')
    await userEvent.click(canvas.getByRole('option', { name: '(4,2)' }))
    await expect(input).toHaveValue('(4,2)')
    await userEvent.clear(input)
    await userEvent.keyboard('<3p')
    await canvas.findByRole('option', { name: '<3p|3p>', hidden: true })
    await userEvent.keyboard('{ArrowDown}')
    await userEvent.click(canvas.getByRole('option', { name: '<3p|3p>' }))
    await expect(input).toHaveValue('<3p|3p>')
  },
}

/** Tap a pattern field on a touch screen to open the keypad and see live suggestions. */
export const TouchEntry: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  args: { value: '52', onChange: () => {} },
  beforeEach: () => {
    // A narrow Storybook viewport alone still has a mouse in CI.
    const matchMedia = window.matchMedia.bind(window)
    const pointer = spyOn(window, 'matchMedia').mockImplementation((query) =>
      matchMedia(query === media.coarsePointer ? 'all' : query),
    )
    return () => pointer.mockRestore()
  },
  play: async ({ canvas, userEvent }) => {
    const input = canvas.getByLabelText('Siteswap pattern')
    const keypad = () => canvas.queryByRole('group', { name: 'Siteswap keypad' })
    await expect(keypad()).not.toBeInTheDocument()
    await userEvent.click(input)
    await expect(keypad()).toBeVisible()
    await expect(input).toHaveAttribute('inputmode', 'none')
    const completion = await canvas.findByRole('button', { name: /^525$/ })
    await userEvent.click(completion)
    await expect(input).toHaveValue('525')
    await userEvent.click(canvas.getByRole('button', { name: 'System keyboard' }))
    await expect(keypad()).not.toBeInTheDocument()
    await expect(input).not.toHaveAttribute('inputmode', 'none')
    await expect(input).toHaveFocus()
    await userEvent.click(canvas.getByRole('button', { name: 'Open siteswap keypad' }))
    await expect(keypad()).toBeVisible()
    await expect(input).toHaveAttribute('inputmode', 'none')
  },
}

/** Enter multi-digit polyrhythm fractions with the siteswap keypad in a narrow field. */
export const MobileFractionKeypad: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  args: {
    label: 'Polyrhythm pattern',
    value: '({',
    onChange: () => {},
    constraints: { supports: ['polyrhythm'] },
    assistance: {
      keypadInitiallyOpen: true,
      suggestions: ['({4,4,4},{6,6})', '({5¹⁄₃x,4,4x,6},{2x,5¹⁄₃x,5¹⁄₃})'],
    },
  },
  play: async ({ canvasElement, userEvent }) => {
    // The keypad opens in a popover, outside the story's root.
    const canvas = within(canvasElement.ownerDocument.body)
    const input = canvas.getByLabelText('Polyrhythm pattern')
    await expect(input).toHaveAttribute('inputmode', 'none')
    const suggestions = await canvas.findByRole('button', { name: 'Suggestions' })
    await userEvent.click(suggestions)
    const completion = canvas.getByRole('option', { name: '({4,4,4},{6,6})' })
    await expect(completion).toBeVisible()
    await expect(suggestions).toHaveAttribute('aria-expanded', 'true')
    await userEvent.click(completion)
    await expect(input).toHaveValue('({4,4,4},{6,6})')
    await expect(canvas.getByRole('button', { name: 'End a passing group' })).toBeDisabled()
    await userEvent.click(canvas.getByRole('button', { name: 'Clear' }))
    await expect(input).toHaveValue('')
    await expect(canvas.getByRole('button', { name: 'Custom fraction' })).toBeDisabled()
    await userEvent.click(canvas.getByRole('button', { name: 'Start a two-hand beat' }))
    await userEvent.click(canvas.getByRole('button', { name: 'Start a polyrhythm hand' }))
    await userEvent.click(canvas.getByRole('button', { name: 'One half' }))
    await expect(input).toHaveValue('({¹⁄₂')
    await userEvent.click(canvas.getByRole('button', { name: 'Separate throws or hands' }))
    await userEvent.click(canvas.getByRole('button', { name: 'Custom fraction' }))
    const numerator = canvas.getByLabelText('Numerator')
    const denominator = canvas.getByLabelText('Denominator')
    await expect(numerator).toHaveValue('')
    await expect(denominator).toHaveValue('')
    await expect(canvas.getByRole('button', { name: 'Go to denominator' })).toHaveTextContent('/')
    await userEvent.click(canvas.getByRole('button', { name: 'Preset fractions' }))
    await userEvent.click(canvas.getByRole('button', { name: '5/2' }))
    await expect(numerator).toHaveValue('5')
    await expect(denominator).toHaveValue('2')
    await expect(canvas.getByText('2¹⁄₂')).toBeVisible()
    await userEvent.clear(denominator)
    await userEvent.clear(numerator)
    await userEvent.keyboard('9{Tab}')
    await expect(numerator).toHaveValue('9')
    await expect(denominator).toHaveFocus()
    await userEvent.clear(numerator)
    for (const key of ['6', '0', 'Go to denominator', '1', '1']) {
      await userEvent.click(canvas.getByRole('button', { name: key }))
    }
    await expect(canvas.getByText('5⁵⁄₁₁')).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Insert fraction' }))
    await expect(input).toHaveValue('({¹⁄₂,5⁵⁄₁₁')
    await userEvent.click(canvas.getByRole('button', { name: 'Done' }))
    await expect(canvas.queryByRole('group', { name: 'Siteswap keypad' })).not.toBeInTheDocument()
    await expect(input).toHaveFocus()
    const keypadButton = canvas.getByRole('button', { name: 'Open siteswap keypad' })
    // Keep focus in the field through pointer down, as tapping a button can on iOS.
    keypadButton.addEventListener('mousedown', (event) => event.preventDefault(), { once: true })
    await userEvent.click(keypadButton)
    await expect(input).not.toHaveFocus()
    await expect(input).toHaveAttribute('inputmode', 'none')
  },
}
