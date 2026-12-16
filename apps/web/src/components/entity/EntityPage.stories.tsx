import { Button, Menu, Text } from '@mantine/core'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { useTranslation } from 'react-i18next'
import { expect, fn, waitFor, within } from 'storybook/test'
import { routines } from '../../../.storybook/msw-handlers'
import { plannedColor } from '../../colors'
import { ForkIcon } from '../../icons'
import { ListIcon } from '../ListIcon'
import { TemplateForm } from '../TemplateForm'
import { EntityPage } from './EntityPage'
import { templateModel } from './models'
import { StatusMark } from '../StatusMark'

const routine = routines[0]

const meta = {
  component: EntityPage,
  tags: ['ai-generated'],
  args: {
    model: templateModel,
    query: { data: routine, isLoading: false, error: null },
    onDeleted: fn(),
    title: (r: typeof routine) => r.name,
    icon: (r: typeof routine) => <ListIcon name={r.icon} size={18} />,
    editForm: (r: typeof routine, form) => (
      <TemplateForm
        initial={{ name: r.name }}
        submitLabel="Save"
        pending={form.pending}
        error={form.error}
        onSubmit={form.submit}
      />
    ),
    deleteNote: (r: typeof routine) => `${r.name}, with its entries.`,
    children: (r: typeof routine) => <Text size="sm">{r.description}</Text>,
  },
} as Meta<typeof EntityPage<typeof routine, { name: string }>>

export default meta
type Story = StoryObj<typeof meta>

/**
 * A record's page as most kinds have it: back, icon and title, Edit
 * beside the record's own actions, and a dots menu ending in Delete. The
 * dots hold what is not for every visit.
 */
export const Default: Story = {
  play: async ({ canvas, userEvent, canvasElement }) => {
    await expect(canvas.getByRole('button', { name: 'Edit routine' })).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'More actions' }))
    const body = within(canvasElement.ownerDocument.body)
    const el = await body.findByRole('menuitem', { name: 'Delete routine' })
    await waitFor(() => expect(el).toBeVisible())
  },
}

/** Edit opens the record's form in a modal; saving goes through the model, not the page. */
export const Editing: Story = {
  play: async ({ canvas, userEvent, canvasElement }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Edit routine' }))
    const body = within(canvasElement.ownerDocument.body)
    const el = await body.findByRole('dialog', { name: 'Edit routine' })
    await waitFor(() => expect(el).toBeVisible())
  },
}

/** A kind with its own extra actions puts them in the dots menu, before Delete. */
export const ExtraMenuItems: Story = {
  args: {
    menuItems: () => <Menu.Item leftSection={<ForkIcon size={14} />}>Duplicate</Menu.Item>,
  },
  play: async ({ canvas, userEvent, canvasElement }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'More actions' }))
    const body = within(canvasElement.ownerDocument.body)
    const el = await body.findByRole('menuitem', { name: 'Duplicate' })
    await waitFor(() => expect(el).toBeVisible())
  },
}

/**
 * A long title with many actions: the actions drop below the title,
 * right-aligned, rather than squeezing it. Narrow screens get this with
 * only a few.
 */
export const ManyActions: Story = {
  render: function Render(args) {
    const { t } = useTranslation()
    return (
      <EntityPage
        {...args}
        actions={() => (
          <>
            <Button size="xs" variant="light">
              {t('shared.startSession', 'Start session')}
            </Button>
            <Button size="xs" variant="light">
              {t('stamp', 'Stamp')}
            </Button>
            <Button size="xs" variant="light">
              {t('common:share', 'Share')}
            </Button>
          </>
        )}
      />
    )
  },
  args: {
    title: () => 'Morning warm-up before the long Saturday practice at the park',
    badges: () => <StatusMark color={plannedColor}>Planned</StatusMark>,
  },
}

/** Someone else's record, or a built-in one: no Edit and no dots, only what the page shows. */
export const ReadOnly: Story = {
  args: { canEdit: () => false, canDelete: () => false },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: 'More actions' })).toBeNull()
  },
}

/** While the record loads. */
export const Loading: Story = {
  args: { query: { data: undefined, isLoading: true, error: null } },
}

/** The read worked and found nothing, e.g. a deleted record's link. */
export const NotFound: Story = {
  args: {
    query: { data: undefined, isLoading: false, error: null },
    notFound: <Text size="sm">This routine does not exist any more.</Text>,
  },
}

/** The read failed: the server's reason, in the kind's own words. */
export const LoadError: Story = {
  args: { query: { data: undefined, isLoading: false, error: new Error('Network down') } },
}
