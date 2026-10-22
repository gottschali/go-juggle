import type { Meta, StoryObj } from '@storybook/react-vite'
import { ReferenceList } from './ReferenceList'

const meta = {
  component: ReferenceList,
  tags: ['ai-generated'],
  args: {
    items: [
      {
        id: 'buhler',
        authors: 'J. Buhler, D. Eisenbud, R. Graham, C. Wright',
        title: 'Juggling Drops and Descents',
        venue: 'The American Mathematical Monthly, 1994',
      },
      {
        id: 'polster',
        authors: 'B. Polster',
        title: 'The Mathematics of Juggling',
        venue: 'Springer, 2003',
        url: 'https://example.com/mathematics-of-juggling',
      },
    ],
  },
} satisfies Meta<typeof ReferenceList>

export default meta
type Story = StoryObj<typeof meta>

/** The sources at the bottom of a page: a linked title where there's a link. */
export const Default: Story = {}
