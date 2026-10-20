import { Anchor, Badge, Button, Group, Paper, Stack, Text } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AddIcon, TemplateIcon } from '../icons'
import { fetchTemplates } from '../api/templates'
import { templateHref } from '../lib/routes'
import { plannedColor } from '../colors'
import { HelpLink } from './HelpLink'
import { ListIcon } from './ListIcon'
import { StampTemplateButton } from './StampTemplateButton'
import { NewTemplateModal } from './TemplateForm'

/**
 * The user's practice routines. A routine is a `practice_template`: the
 * blueprint a recurring session is stamped out of, which is #119's
 * "practice routine" and is called that in the UI (docs/adr/0002).
 */
export function PracticeRoutines() {
  const navigate = useNavigate()
  const [creating, setCreating] = useState(false)
  const templatesQuery = useQuery({ queryKey: ['practice-templates'], queryFn: fetchTemplates })
  const templates = templatesQuery.data ?? []

  return (
    <Stack gap={6}>
      <Group justify="space-between" align="flex-end">
        <Group gap={4}>
          <TemplateIcon size={14} />
          <Text size="sm" fw={500}>
            Routines
          </Text>
          <HelpLink
            topic="plans"
            label="Plans, routines, the bar and spaced repetition: how the app decides what to practise"
          />
          {templates.length > 0 ? (
            <Badge size="xs" variant="light" color={plannedColor}>
              {templates.length}
            </Badge>
          ) : null}
        </Group>
        <Button
          size="xs"
          variant="light"
          leftSection={<AddIcon size={14} />}
          onClick={() => setCreating(true)}
        >
          New routine
        </Button>
      </Group>
      {templates.length === 0 ? (
        <Text size="xs" c="dimmed">
          No routines yet. A routine is a plan you keep: warmup, the tricks you are working on, a
          cooldown. Make one here, or save a session you liked as one.
        </Text>
      ) : (
        <Paper withBorder p="xs" radius="md">
          <Stack gap={6}>
            {templates.map((template) => (
              <Group key={template.id} gap="xs" wrap="nowrap" justify="space-between">
                <Group gap="xs" wrap="nowrap" miw={0}>
                  <ListIcon name={template.icon} size={16} />
                  <Anchor component={Link} to={templateHref(template.id)} size="sm" truncate>
                    {template.name}
                  </Anchor>
                  {template.description ? (
                    <Text size="xs" c="dimmed" truncate>
                      {template.description}
                    </Text>
                  ) : null}
                </Group>
                <StampTemplateButton templateId={template.id} />
              </Group>
            ))}
          </Stack>
        </Paper>
      )}
      <NewTemplateModal
        opened={creating}
        onClose={() => setCreating(false)}
        onCreated={(template) => navigate(templateHref(template.id))}
      />
    </Stack>
  )
}
