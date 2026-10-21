import { Button, Popover, Stack, Text, TextInput, Tooltip } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useDisclosure } from '@mantine/hooks'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { StampTemplateIcon, UpNextIcon } from '../icons'
import { errorMessage } from '../api/auth'
import { isoDate } from '../api/stats'
import { stampTemplate } from '../api/templates'
import { planQueries } from '../api/plans'
import { planHref } from '../lib/routes'
import { uuidv7 } from '../lib/uuid'
import { dangerColor, neutralColor } from '../colors'

/**
 * Runs a routine: it is stamped into a plan for a day, which is then an
 * ordinary plan, editable before and during the session. The entries'
 * order keys are copied verbatim, so the routine's shape survives exactly
 * (docs/adr/0002).
 */
export function StampTemplateButton({
  templateId,
  variant = 'light',
}: {
  templateId: string
  variant?: 'light' | 'subtle' | 'filled'
}) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [opened, { set: setOpened, close, toggle }] = useDisclosure(false)
  const [day, setDay] = useState(() => isoDate(new Date()))
  const [error, setError] = useState<string | null>(null)
  const stamp = useMutation({
    mutationFn: (scheduledFor: string | undefined) =>
      stampTemplate(templateId, uuidv7(), scheduledFor),
    onSuccess: (plan) => {
      setError(null)
      close()
      queryClient.invalidateQueries({ queryKey: planQueries.all() })
      navigate(planHref(plan.id))
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  return (
    <Popover
      opened={opened}
      onChange={setOpened}
      position="bottom-end"
      withArrow
      shadow="md"
      trapFocus
    >
      <Popover.Target>
        <Button
          size="xs"
          variant={variant}
          leftSection={<StampTemplateIcon size={14} />}
          onClick={toggle}
        >
          Plan it
        </Button>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="xs">
          <TextInput
            type="date"
            size="xs"
            label="Practising on"
            value={day}
            onChange={(e) => setDay(e.currentTarget.value)}
            data-autofocus
          />
          {error ? (
            <Text size="xs" c={dangerColor}>
              {error}
            </Text>
          ) : null}
          <Button
            size="xs"
            onClick={() => stamp.mutate(day)}
            loading={stamp.isPending}
            disabled={day === ''}
          >
            Make the plan
          </Button>
          <Tooltip label="Fills the undated Up next queue, which has to be empty of a plan already">
            <Button
              size="xs"
              variant="subtle"
              color={neutralColor}
              leftSection={<UpNextIcon size={14} />}
              onClick={() => stamp.mutate(undefined)}
              loading={stamp.isPending}
            >
              Up next instead
            </Button>
          </Tooltip>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}
