import { ActionIcon, Group, Input, Tooltip, VisuallyHidden } from '@mantine/core'
import type { ReactNode } from 'react'
import { neutralColor } from '../colors'
import { HintIcon } from '../icons'
import { fieldHintId, fieldLabelId } from '../lib/fieldHint'

/**
 * A field's label with an explanation behind an info icon beside it, for
 * text that helps the first time and only takes room after: what "Around
 * state" does, what "Max distance" counts. The tooltip opens on hover, on
 * focus and on a tap. Spread `fieldHintProps(fieldId)` (lib/fieldHint) on
 * the field, which takes no `label` of its own: the label names it. A
 * screen reader reads the hint on the info button, right after the label.
 *
 * Keep a field's `description` for what the user must know before using
 * it (a field is disabled until another is filled, say), and use HelpLink
 * where the explanation is a whole help article.
 */
export function FieldLabel({
  fieldId,
  label,
  hint,
  hintLabel,
}: {
  fieldId: string
  label: ReactNode
  hint: string
  /** The info button's name, "About max distance"; plain text, as the label may hold markup. */
  hintLabel: string
}) {
  return (
    <Group gap={4} wrap="nowrap">
      <Input.Label id={fieldLabelId(fieldId)} htmlFor={fieldId}>
        {label}
      </Input.Label>
      <Tooltip label={hint} multiline w={260} events={{ hover: true, focus: true, touch: true }}>
        <ActionIcon
          size="xs"
          color={neutralColor}
          aria-label={hintLabel}
          aria-describedby={fieldHintId(fieldId)}
        >
          <HintIcon size={14} />
        </ActionIcon>
      </Tooltip>
      <VisuallyHidden id={fieldHintId(fieldId)}>{hint}</VisuallyHidden>
    </Group>
  )
}
