import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import SiteswapTransformPanel from './SiteswapTransformPanel'

const meta = {
  component: SiteswapTransformPanel,
  tags: ['ai-generated'],
} satisfies Meta<typeof SiteswapTransformPanel>

export default meta
type Story = StoryObj<typeof meta>

/** Compare a synchronous pattern with the two ways to stagger its hands. */
export const SyncToAsync: Story = {
  parameters: { route: '/apps/transform/slide?pattern=%284x%2C2x%29' },
  play: async ({ canvas }) => {
    for (const name of [
      'Original ladder diagram of (4x,2x)',
      'Slid ladder diagram of 3',
      'Slid ladder diagram of 51',
    ]) {
      const ladder = await canvas.findByRole('img', { name }, { timeout: 10_000 })
      await expect(within(ladder).getByText('6', { exact: true })).toBeVisible()
    }
  },
}

/** Follow the crossing 1 as sliding a hand reduces its flight time to zero. */
export const BlockedSlide: Story = {
  parameters: { route: '/apps/transform/slide?pattern=441' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Slide left hand' }, { timeout: 10_000 }),
    )
    await expect(await canvas.findByText(/would have to land on the same beat/)).toBeVisible()
    await expect(canvas.getAllByText('0x', { exact: true })).toHaveLength(2)
  },
}

/** From a PrechacThis link, only its host and path changed: the pattern read back as a siteswap. */
export const PrechacThisLink: Story = {
  parameters: {
    route: '/apps/transform/prechac?pattern=[p(4.5,1,7),p(3,0,3),p(3,0,3)]&persons=2',
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('4.5p 3 3', {}, { timeout: 10_000 })).toBeVisible()
    await expect(await canvas.findByText('966')).toBeVisible()
  },
}

/** Four jugglers half a beat apart: only Prechac notation writes them, so there is no siteswap to open. */
export const PrechacBetweenBeats: Story = {
  parameters: { route: '/apps/transform/prechac?pattern=1.5p1+1.5p1&persons=4' },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(/No siteswap writes it/, {}, { timeout: 10_000 }),
    ).toBeVisible()
  },
}
