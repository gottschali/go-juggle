import { Button, Popover, Stack, TextInput } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useDisclosure } from '@mantine/hooks'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { StampTemplateIcon } from '../icons'
import { isoDate } from '../api/stats'
import { stampTemplate } from '../api/templates'
import { planQueries } from '../api/plans'
import { planHref } from '../lib/routes'
import { uuidv7 } from '../lib/uuid'
import { ErrorText } from './ErrorAlert'
import { useTranslation } from 'react-i18next'

/**
 * Runs a routine: it is stamped into a plan for a day, which is then an
 * ordinary plan, editable before and during the session. The entries'
 * order keys are copied verbatim, so the routine's shape survives exactly.
 * Always for a day: the undated Up next queue is filled from a trick's
 * page or the suggestions, not from a routine, as it may hold a plan
 * already.
 */
export function StampTemplateButton({
  templateId,
  variant = 'light',
}: {
  templateId: string
  variant?: 'light' | 'subtle' | 'filled'
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [opened, { set: setOpened, close, toggle }] = useDisclosure(false)
  const [day, setDay] = useState(() => isoDate(new Date()))
  const stamp = useMutation({
    mutationFn: (scheduledFor: string) => stampTemplate(templateId, uuidv7(), scheduledFor),
    onSuccess: (plan) => {
      close()
      queryClient.invalidateQueries({ queryKey: planQueries.all() })
      navigate(planHref(plan.id))
    },
    meta: { showsError: true },
  })

  return (
    <Popover opened={opened} onChange={setOpened} position="bottom-end" trapFocus>
      <Popover.Target>
        <Button
          size="xs"
          variant={variant}
          leftSection={<StampTemplateIcon size={14} />}
          onClick={toggle}
        >
          {t('ui.planIt', 'Plan it')}
        </Button>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="xs">
          <TextInput
            type="date"
            size="xs"
            label={t('shared.practisingOn', 'Practising on')}
            value={day}
            onChange={(e) => setDay(e.currentTarget.value)}
            data-autofocus
          />
          <ErrorText error={stamp.error} />
          <Button
            size="xs"
            onClick={() => stamp.mutate(day)}
            loading={stamp.isPending}
            disabled={day === ''}
          >
            {t('ui.makeThePlan', 'Make the plan')}
          </Button>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}
