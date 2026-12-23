import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import MarkdownEmbed from './MarkdownEmbed'

const meta = {
  component: MarkdownEmbed,
  tags: ['ai-generated'],
  args: { kind: 'animation', pattern: '531' },
} satisfies Meta<typeof MarkdownEmbed>

export default meta
type Story = StoryObj<typeof meta>

/** A ```animation fence in a post or help article: the pattern, moving. */
export const Animation: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Open 531 in Siteswap Info' })).toHaveAttribute(
      'href',
      '/apps/info?pattern=531',
    )
  },
}

/** A ```ladder fence: the pattern's ladder diagram, whichever diagram the reader picked elsewhere. */
export const Ladder: Story = { args: { kind: 'ladder', pattern: '441' } }

/** A ```causal fence: the pattern's causal diagram, for an article on passing. */
export const Causal: Story = {
  args: { kind: 'causal', pattern: '<3p33|3p33>' },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole('img', { name: 'Causal diagram of <3p33|3p33>' }),
    ).toBeVisible()
  },
}

/** A ```siteswap-info fence: the info table, with an input to try another pattern. */
export const SiteswapInfo: Story = {
  args: { kind: 'siteswap-info', pattern: '441' },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText('Siteswap pattern')).toHaveValue('441')
    await expect(await canvas.findByText('Full period')).toBeVisible()
  },
}

/** A ```swaps frozen=true fence: a diagram to swap landing sites in, without a field to change the pattern. */
export const Swaps: Story = { args: { kind: 'swaps', pattern: '3', options: 'frozen=true' } }

/** A ```rearrange fence: throws that do not juggle as written, and an order of them that does. */
export const Rearrange: Story = { args: { kind: 'rearrange', pattern: '456' } }

/** An ```animator prop=club fence: the 3D animator with its controls, started on clubs. */
export const Animator: Story = {
  args: { kind: 'animator', pattern: '5', options: 'prop=club' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Animation settings' })).toBeVisible()
  },
}
