import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { generatePyramid } from '../lib/pyramid'
import { PyramidRows } from './PyramidRows'

const rows = generatePyramid(3, 100, {})

const meta = {
  component: PyramidRows,
  tags: ['ai-generated'],
  args: { run: { rows, strict: false, result: [] } },
} satisfies Meta<typeof PyramidRows>

export default meta
type Story = StoryObj<typeof meta>

/** The pyramid setup's preview: the rows a run would have, nothing logged yet. */
export const Preview: Story = {}

/**
 * A run under way: the base row done with one drop, the second row on its
 * third rep, the rows above still locked.
 */
export const Running: Story = {
  args: {
    live: true,
    run: {
      rows,
      strict: false,
      result: [
        { attempts: [true, true, false, true, true, true, true, true, true, true] },
        { attempts: [true, true] },
      ],
    },
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('img', { name: /7 reps of \d+ catches: 2 made, 0 dropped, Now/ }),
    ).toBeVisible()
    await expect(canvas.getByRole('img', { name: /1 rep of 100 catches: .*Locked/ })).toBeVisible()
  },
}

/** Strict drops: the drop on the second row restarted it, so only the made reps since show. */
export const Strict: Story = {
  args: {
    live: true,
    run: {
      rows,
      strict: true,
      result: [{ attempts: Array(10).fill(true) }, { attempts: [true, true, false, true] }],
    },
  },
}
